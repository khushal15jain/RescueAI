import { Router } from "express";
import { z } from "zod";
import rateLimit from "express-rate-limit";
import { desc, eq } from "drizzle-orm";
import multer from "multer";
import { getDb } from "../db";
import { aiAnalysis } from "@shared/schema";
import {
  classifyEmergencyText,
  analyzeDisasterImage,
  chatWithAssistant,
  getAiConfigStatus,
  VisionProviderError,
} from "../services/aiService";
import { requireAuth, requireRole, optionalAuth } from "../middleware/auth";
import { imageUpload, ImageValidationError } from "../middleware/upload";

const router = Router();

const aiLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "AI request rate limit exceeded. Please wait briefly." },
});

router.get("/status", (_req, res) => {
  return res.json(getAiConfigStatus());
});

router.post("/classify", aiLimiter, optionalAuth, async (req, res) => {
  try {
    const schema = z.object({
      description: z.string().trim().min(5).max(2000),
      categoryHint: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: "Please provide an emergency description (min 5 chars)." });
    }

    const result = await classifyEmergencyText(
      parsed.data.description,
      parsed.data.categoryHint
    );
    return res.json({ classification: result });
  } catch (err) {
    console.error("[AI CLASSIFY ERROR]", err);
    return res.status(500).json({ error: "Classification failed." });
  }
});

router.post(
  "/analyze-image",
  aiLimiter,
  requireAuth,
  (req, res, next) => {
    imageUpload.single("image")(req, res, (err) => {
      if (err) {
        if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
          return res.status(413).json({
            success: false,
            errorCode: "FILE_TOO_LARGE",
            error: "Image exceeds the 5 MB maximum upload limit.",
          });
        }
        return res.status(400).json({
          success: false,
          errorCode: "INVALID_UPLOAD",
          error: err.message || "Invalid image upload.",
        });
      }
      next();
    });
  },
  async (req, res) => {
    const db = await getDb();
    try {
      if (!req.file) {
        return res.status(400).json({
          success: false,
          errorCode: "EMPTY_UPLOAD",
          error: "Image file is required. Please select a JPG, PNG, or WEBP image.",
        });
      }

      const imageUrl = `/uploads/${req.file.filename}`;
      const emergencyId = req.body?.emergencyId
        ? Number(req.body.emergencyId)
        : null;

      let result;
      try {
        result = await analyzeDisasterImage({
          filePath: req.file.path,
          mimeType: req.file.mimetype,
          sizeBytes: req.file.size,
        });
      } catch (err) {
        if (err instanceof ImageValidationError) {
          return res.status(err.statusCode).json({
            success: false,
            errorCode: "INVALID_IMAGE_CONTENT",
            error: err.message,
          });
        }

        if (err instanceof VisionProviderError) {
          console.error(
            `[AI VISION PROVIDER ERROR] provider=${err.provider} model=${err.model} code=${err.errorCode} status=${err.statusCode}`
          );

          await db.insert(aiAnalysis).values({
            emergencyId,
            userId: req.user!.id,
            analysisType: "vision_damage",
            analysisStatus: "failed",
            category: "Uncertain",
            priority: "Unknown",
            affectedPeople: null,
            medicalRequired: false,
            keywords: "[]",
            explanation: err.message,
            classificationMethod: "vision_llm",
            providerUsed: err.provider,
            modelUsed: err.model,
            errorDetails: `${err.errorCode}: ${err.message}`,
            imageUrl,
            reviewedByAdmin: false,
          });

          return res.status(err.statusCode).json({
            success: false,
            errorCode: err.errorCode,
            error: err.message,
            provider: err.provider,
            model: err.model,
            imageUrl,
          });
        }

        throw err;
      }

      if (result.status === "unconfigured") {
        const [saved] = await db
          .insert(aiAnalysis)
          .values({
            emergencyId,
            userId: req.user!.id,
            analysisType: "vision_damage",
            analysisStatus: "unconfigured",
            category: "Uncertain",
            priority: "Unknown",
            affectedPeople: null,
            medicalRequired: false,
            keywords: "[]",
            explanation: result.summary,
            classificationMethod: "vision_unavailable",
            providerUsed: "None",
            modelUsed: "None",
            errorDetails: "VISION_NOT_CONFIGURED",
            imageUrl,
            reviewedByAdmin: false,
          })
          .returning();

        return res.status(503).json({
          success: false,
          status: "unconfigured",
          errorCode: "VISION_NOT_CONFIGURED",
          error: result.summary,
          fileMetadata: result.fileMetadata,
          imageUrl,
          recordId: saved.id,
          analyzedAt: result.analyzedAt,
        });
      }

      const structured = result.analysis!;
      const [saved] = await db
        .insert(aiAnalysis)
        .values({
          emergencyId,
          userId: req.user!.id,
          analysisType: "vision_damage",
          analysisStatus: "completed",
          category: structured.disaster_type,
          priority: structured.severity,
          affectedPeople: null,
          medicalRequired: structured.possible_rescue_requirements.some((r) =>
            r.toLowerCase().includes("medical")
          ),
          keywords: JSON.stringify([
            ...structured.hazards,
            ...structured.visible_damage,
          ].slice(0, 10)),
          explanation: structured.description,
          classificationMethod: "vision_llm",
          providerUsed: result.provider,
          modelUsed: result.model,
          structuredResult: JSON.stringify(structured),
          imageUrl,
          reviewedByAdmin: false,
        })
        .returning();

      return res.status(200).json({
        success: true,
        status: "analyzed",
        analysis: structured,
        provider: result.provider,
        model: result.model,
        modelLabel: result.modelLabel,
        classificationMethod: result.classificationMethod,
        fileMetadata: result.fileMetadata,
        analyzedAt: result.analyzedAt,
        imageUrl,
        recordId: saved.id,
      });
    } catch (err) {
      console.error("[AI VISION ERROR]", err);
      return res.status(500).json({
        success: false,
        errorCode: "VISION_INTERNAL_ERROR",
        error: "Image analysis failed due to an unexpected server error.",
      });
    }
  }
);

router.get("/vision-history", requireAuth, async (req, res) => {
  try {
    const db = await getDb();
    const isAdmin = req.user!.role === "admin";
    const rows = isAdmin
      ? await db
          .select()
          .from(aiAnalysis)
          .where(eq(aiAnalysis.analysisType, "vision_damage"))
          .orderBy(desc(aiAnalysis.createdAt))
      : await db
          .select()
          .from(aiAnalysis)
          .where(eq(aiAnalysis.userId, req.user!.id))
          .orderBy(desc(aiAnalysis.createdAt));

    const visionRows = rows.filter((r) => r.analysisType === "vision_damage");

    return res.json({
      history: visionRows.slice(0, 20).map((r) => ({
        ...r,
        structuredResult: (() => {
          try {
            return r.structuredResult ? JSON.parse(r.structuredResult) : null;
          } catch {
            return null;
          }
        })(),
      })),
    });
  } catch (err) {
    console.error("[VISION HISTORY ERROR]", err);
    return res.status(500).json({ error: "Failed to load vision history." });
  }
});

// Delete a stored vision analysis record and its uploaded file (owner or admin)
router.delete("/vision/:id", requireAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "Invalid vision record ID." });
    }

    const db = await getDb();
    const [existing] = await db
      .select()
      .from(aiAnalysis)
      .where(eq(aiAnalysis.id, id));

    if (!existing) {
      return res.status(404).json({ error: "Vision record not found." });
    }

    if (req.user!.role !== "admin" && existing.userId !== req.user!.id) {
      return res
        .status(403)
        .json({ error: "Forbidden: you can only delete your own vision records." });
    }

    await db.delete(aiAnalysis).where(eq(aiAnalysis.id, id));

    if (existing.imageUrl) {
      const fs = await import("node:fs");
      const path = await import("node:path");
      const { UPLOAD_DIR } = await import("../middleware/upload");
      const { emergencyRequests } = await import("@shared/schema");

      const [stillUsedInAi, stillUsedInEmg] = await Promise.all([
        db
          .select({ id: aiAnalysis.id })
          .from(aiAnalysis)
          .where(eq(aiAnalysis.imageUrl, existing.imageUrl)),
        db
          .select({ id: emergencyRequests.id })
          .from(emergencyRequests)
          .where(eq(emergencyRequests.imageUrl, existing.imageUrl)),
      ]);

      if (stillUsedInAi.length === 0 && stillUsedInEmg.length === 0) {
        const safeName = path.basename(existing.imageUrl);
        const filePath = path.join(UPLOAD_DIR, safeName);
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      }
    }

    return res.json({ deleted: true, id });
  } catch (err) {
    console.error("[VISION DELETE ERROR]", err);
    return res.status(500).json({ error: "Failed to delete vision record." });
  }
});

// Admin human verification / correction of Vision AI analysis (preserves original AI result)
router.patch(
  "/vision/:id/verify",
  requireAuth,
  requireRole("admin"),
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      const schema = z.object({
        humanCorrectedCategory: z.string().trim().min(1).max(100).optional(),
        humanCorrectedSeverity: z
          .enum(["Critical", "High", "Medium", "Low", "Unknown"])
          .optional(),
        humanCorrectionNotes: z.string().trim().max(500).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!Number.isInteger(id) || !parsed.success) {
        return res.status(400).json({ error: "Invalid verification payload." });
      }

      const db = await getDb();
      const [existing] = await db
        .select()
        .from(aiAnalysis)
        .where(eq(aiAnalysis.id, id));
      if (!existing) {
        return res.status(404).json({ error: "Vision analysis record not found." });
      }

      const [updated] = await db
        .update(aiAnalysis)
        .set({
          reviewedByAdmin: true,
          humanVerifiedBy: req.user!.id,
          humanVerifiedAt: new Date(),
          humanCorrectedCategory:
            parsed.data.humanCorrectedCategory ?? existing.category,
          humanCorrectedSeverity:
            parsed.data.humanCorrectedSeverity ?? existing.priority,
          humanCorrectionNotes: parsed.data.humanCorrectionNotes || "",
        })
        .where(eq(aiAnalysis.id, id))
        .returning();

      return res.json({ record: updated });
    } catch (err) {
      console.error("[VISION VERIFY ERROR]", err);
      return res.status(500).json({ error: "Failed to verify vision analysis." });
    }
  }
);

router.post("/chat", aiLimiter, optionalAuth, async (req, res) => {
  try {
    const schema = z.object({
      message: z.string().trim().min(1).max(1500),
      language: z.enum(["en", "te"]).default("en"),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Message text is required." });
    }

    const result = await chatWithAssistant(parsed.data);
    return res.json(result);
  } catch (err) {
    console.error("[AI CHAT ERROR]", err);
    return res.status(500).json({ error: "Assistant failed to respond." });
  }
});

export default router;
