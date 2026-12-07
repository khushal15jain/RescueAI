import { Router } from "express";
import { z } from "zod";
import rateLimit from "express-rate-limit";
import { desc, eq } from "drizzle-orm";
import { getDb } from "../db";
import { aiAnalysis } from "@shared/schema";
import {
  classifyEmergencyText,
  analyzeDisasterImage,
  chatWithAssistant,
  getAiConfigStatus,
} from "../services/aiService";
import { requireAuth, optionalAuth } from "../middleware/auth";
import { imageUpload } from "../middleware/upload";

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
        return res
          .status(400)
          .json({ error: err.message || "Invalid image file." });
      }
      next();
    });
  },
  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: "Image file is required." });
      }

      const demoMode =
        req.body?.demoMode === "true" || req.body?.demoMode === true;

      const result = await analyzeDisasterImage({
        filePath: req.file.path,
        mimeType: req.file.mimetype,
        sizeBytes: req.file.size,
        demoMode,
      });

      const imageUrl = `/uploads/${req.file.filename}`;
      const db = await getDb();

      const detectedLabels = result.labels
        .filter((l) => l.detected)
        .map((l) => l.feature);

      const [saved] = await db
        .insert(aiAnalysis)
        .values({
          emergencyId: req.body?.emergencyId
            ? Number(req.body.emergencyId)
            : null,
          analysisType: "vision_damage",
          category:
            detectedLabels.includes("Floodwater") ||
            detectedLabels.includes("Waterlogged roads")
              ? "Flood"
              : detectedLabels.includes("Damaged infrastructure") ||
                  detectedLabels.includes("Visible structural damage")
                ? "Infrastructure Damage"
                : "Other",
          priority: detectedLabels.length >= 2 ? "High" : "Medium",
          affectedPeople: null,
          medicalRequired: false,
          keywords: JSON.stringify(detectedLabels),
          explanation: result.summary,
          classificationMethod: result.classificationMethod,
          imageUrl,
          visionLabels: JSON.stringify(result.labels),
          reviewedByAdmin: false,
        })
        .returning();

      return res.json({
        analysis: result,
        imageUrl,
        recordId: saved.id,
      });
    } catch (err) {
      console.error("[AI VISION ERROR]", err);
      return res.status(500).json({ error: "Image analysis failed." });
    }
  }
);

router.get("/vision-history", requireAuth, async (_req, res) => {
  try {
    const db = await getDb();
    const rows = await db
      .select()
      .from(aiAnalysis)
      .where(eq(aiAnalysis.analysisType, "vision_damage"))
      .orderBy(desc(aiAnalysis.createdAt));

    return res.json({
      history: rows.slice(0, 20).map((r) => ({
        ...r,
        labels: (() => {
          try {
            return r.visionLabels ? JSON.parse(r.visionLabels) : [];
          } catch {
            return [];
          }
        })(),
      })),
    });
  } catch (err) {
    console.error("[VISION HISTORY ERROR]", err);
    return res.status(500).json({ error: "Failed to load vision history." });
  }
});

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
