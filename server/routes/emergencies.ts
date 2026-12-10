import crypto from "node:crypto";
import { Router } from "express";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import rateLimit from "express-rate-limit";
import { getDb } from "../db";
import {
  emergencyRequests,
  aiAnalysis,
  assignments,
  rescueTeams,
  shelters,
  users,
  rescueUpdates,
  emergencyStatusHistory,
  medicalOperations,
} from "@shared/schema";
import {
  EMERGENCY_CATEGORIES,
  EMERGENCY_STATUSES,
  MEDICAL_OPERATION_STATUSES,
  MEDICAL_URGENCIES,
  PRIORITY_LEVELS,
  TEAM_OPERATIONAL_STATUSES,
  WS_EVENTS,
  type EmergencyStatus,
} from "@shared/constants";
import { requireAuth, requireRole, optionalAuth } from "../middleware/auth";
import {
  imageUpload,
  ImageValidationError,
  validateAndInspectUploadedImage,
} from "../middleware/upload";
import {
  analyzeDisasterImage,
  classifyEmergencyText,
  getAiConfigStatus,
  VisionProviderError,
} from "../services/aiService";
import { haversineDistanceKm } from "../utils/geo";
import { broadcastEvent } from "../services/realtime";
import {
  HttpError,
  insertNotificationSafe,
  isValidEmergencyTransition,
  sanitizeEmergencyForPublic,
  submitRescueProgressUpdate,
} from "../services/rescueService";

const router = Router();

const sosLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many SOS submissions. Please wait before retrying." },
});

const rescueUpdateLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many rescue progress updates. Please wait briefly." },
});

const createEmergencySchema = z.object({
  category: z.enum(EMERGENCY_CATEGORIES),
  description: z
    .string()
    .trim()
    .min(10, "Please describe the emergency in at least 10 characters.")
    .max(2000),
  affectedPeople: z.coerce.number().int().min(1).max(10000).default(1),
  contactInfo: z
    .string()
    .trim()
    .min(5, "Contact phone or info is required.")
    .max(100),
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  address: z
    .string()
    .trim()
    .min(3, "Address or nearby landmark is required.")
    .max(300),
  reportedAt: z.string().optional(),
  idempotencyKey: z.string().trim().max(120).optional(),
});

function generateEmergencyCode() {
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `EMG-${year}-${suffix}`;
}

router.post(
  "/",
  requireAuth,
  sosLimiter,
  (req, res, next) => {
    if (req.is("multipart/form-data")) {
      imageUpload.single("image")(req, res, (err) => {
        if (err) {
          return res.status(400).json({ error: err.message || "Invalid image upload." });
        }
        next();
      });
    } else {
      next();
    }
  },
  async (req, res) => {
    try {
      const parsed = createEmergencySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: parsed.error.issues[0]?.message || "Invalid SOS input.",
        });
      }

      const data = parsed.data;
      const db = await getDb();

      // Duplicate submission protection via idempotencyKey
      if (data.idempotencyKey) {
        const existing = await db
          .select()
          .from(emergencyRequests)
          .where(eq(emergencyRequests.idempotencyKey, data.idempotencyKey));
        if (existing.length > 0) {
          return res.status(200).json({
            duplicate: true,
            emergency: existing[0],
            disclaimer:
              "Duplicate SOS submission prevented. Returning existing recorded request.",
          });
        }
      }

      // Validate actual image content if an image was uploaded
      if (req.file) {
        try {
          validateAndInspectUploadedImage(req.file.path);
        } catch (imgErr) {
          if (imgErr instanceof ImageValidationError) {
            return res.status(imgErr.statusCode).json({ error: imgErr.message });
          }
          throw imgErr;
        }
      }

      // Run AI / Rule-Based Classification on description
      const aiResult = await classifyEmergencyText(data.description, data.category);

      const finalAffected =
        data.affectedPeople > 1
          ? data.affectedPeople
          : aiResult.affectedPeople ?? data.affectedPeople;

      const imageUrl = req.file ? `/uploads/${req.file.filename}` : null;
      const reportedAtDate = data.reportedAt
        ? new Date(data.reportedAt)
        : new Date();
      const validReportedAt = Number.isNaN(reportedAtDate.getTime())
        ? new Date()
        : reportedAtDate;

      const txOut = await db.transaction(async (tx) => {
        const [created] = await tx
          .insert(emergencyRequests)
          .values({
            emergencyCode: generateEmergencyCode(),
            userId: req.user!.id,
            category: data.category,
            description: data.description,
            priority: aiResult.priority,
            classificationMethod: aiResult.classificationMethod,
            affectedPeople: finalAffected,
            rescuedCount: 0,
            injuredCount: 0,
            missingCount: 0,
            remainingCount: finalAffected,
            rescueProgressPct: 0,
            idempotencyKey: data.idempotencyKey || null,
            contactInfo: data.contactInfo,
            latitude: data.latitude,
            longitude: data.longitude,
            address: data.address,
            imageUrl,
            status: "REPORTED",
            reportedAt: validReportedAt,
            isDemo: false,
          })
          .returning();

        const [analysisRecord] = await tx
          .insert(aiAnalysis)
          .values({
            emergencyId: created.id,
            userId: req.user!.id,
            analysisType: "text_classification",
            analysisStatus: "completed",
            category: aiResult.category,
            priority: aiResult.priority,
            affectedPeople: aiResult.affectedPeople ?? finalAffected,
            medicalRequired: aiResult.medicalRequired,
            keywords: JSON.stringify(aiResult.keywords),
            explanation: aiResult.explanation,
            classificationMethod: aiResult.classificationMethod,
            reviewedByAdmin: false,
          })
          .returning();

        await tx.insert(emergencyStatusHistory).values({
          emergencyId: created.id,
          previousStatus: null,
          newStatus: "REPORTED",
          changedBy: req.user!.id,
          reason: "Emergency SOS submitted by citizen.",
          isAdminOverride: false,
        });

        await insertNotificationSafe(tx, {
          userId: req.user!.id,
          emergencyId: created.id,
          message: `Emergency ${created.emergencyCode} (${created.category} - ${created.priority}) submitted and queued for verification.`,
          type: "submitted",
          dedupeKey: `emg-${created.id}-submitted-citizen`,
        });

        const admins = await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.role, "admin"));

        for (const a of admins) {
          await insertNotificationSafe(tx, {
            userId: a.id,
            emergencyId: created.id,
            message: `New ${created.priority} SOS (${created.emergencyCode}): ${created.category} at ${created.address} (${created.affectedPeople} affected).`,
            type: "sos_alert",
            dedupeKey: `emg-${created.id}-submitted-admin-${a.id}`,
          });
        }

        return { created, analysisRecord };
      });

      // Run Vision AI analysis for SOS photo when a vision provider is configured
      let visionRecord: any = null;
      if (req.file && imageUrl && getAiConfigStatus().visionConfigured) {
        try {
          const visionRes = await analyzeDisasterImage({
            filePath: req.file.path,
            mimeType: req.file.mimetype,
            sizeBytes: req.file.size,
          });
          if (visionRes.status === "analyzed" && visionRes.analysis) {
            const st = visionRes.analysis;
            const [savedVision] = await db
              .insert(aiAnalysis)
              .values({
                emergencyId: txOut.created.id,
                userId: req.user!.id,
                analysisType: "vision_damage",
                analysisStatus: "completed",
                category: st.disaster_type,
                priority: st.severity,
                affectedPeople: null,
                medicalRequired: st.possible_rescue_requirements.some((r) =>
                  r.toLowerCase().includes("medical")
                ),
                keywords: JSON.stringify(
                  [...st.hazards, ...st.visible_damage].slice(0, 10)
                ),
                explanation: st.description,
                classificationMethod: "vision_llm",
                providerUsed: visionRes.provider,
                modelUsed: visionRes.model,
                structuredResult: JSON.stringify(st),
                imageUrl,
                reviewedByAdmin: false,
              })
              .returning();
            visionRecord = { ...savedVision, structuredResult: st };
          }
        } catch (vErr: any) {
          const errMsg =
            vErr instanceof VisionProviderError
              ? `${vErr.errorCode}: ${vErr.message}`
              : "Vision analysis failed during SOS submission.";
          await db.insert(aiAnalysis).values({
            emergencyId: txOut.created.id,
            userId: req.user!.id,
            analysisType: "vision_damage",
            analysisStatus: "failed",
            category: "Uncertain",
            priority: "Unknown",
            affectedPeople: null,
            medicalRequired: false,
            keywords: "[]",
            explanation: errMsg,
            classificationMethod: "vision_llm",
            errorDetails: errMsg,
            imageUrl,
            reviewedByAdmin: false,
          });
        }
      }

      broadcastEvent("emergency:created", {
        emergency: sanitizeEmergencyForPublic(txOut.created),
        aiAnalysis: txOut.analysisRecord,
      });

      return res.status(201).json({
        emergency: txOut.created,
        aiAnalysis: {
          ...txOut.analysisRecord,
          keywords: aiResult.keywords,
          modelLabel: aiResult.modelLabel,
        },
        visionAnalysis: visionRecord,
        disclaimer:
          "Request saved to RescueGrid AI coordination database. RescueGrid AI does not transmit alerts directly to official emergency services.",
      });
    } catch (err) {
      console.error("[EMERGENCY CREATE ERROR]", err);
      return res
        .status(500)
        .json({ error: "Failed to submit emergency request." });
    }
  }
);

router.get("/", optionalAuth, async (req, res) => {
  try {
    const db = await getDb();
    const {
      category,
      priority,
      status,
      search,
      mine,
      includeDemo = "true",
      activeOnly = "false",
      page = "1",
      limit = "50",
    } = req.query as Record<string, string | undefined>;

    const [allRows, allAnalyses, allAssignments, allTeams] = await Promise.all([
      db
        .select()
        .from(emergencyRequests)
        .orderBy(desc(emergencyRequests.createdAt)),
      db.select().from(aiAnalysis).orderBy(desc(aiAnalysis.createdAt)),
      db.select().from(assignments).orderBy(desc(assignments.assignedAt)),
      db.select().from(rescueTeams),
    ]);

    const teamMap = new Map(allTeams.map((t) => [t.id, t]));
    const myTeam =
      req.user?.role === "rescue_team"
        ? allTeams.find((t) => t.userId === req.user!.id)
        : undefined;

    const analysisByEmergency = new Map<number, typeof allAnalyses[number]>();
    for (const a of allAnalyses) {
      if (a.emergencyId && !analysisByEmergency.has(a.emergencyId)) {
        analysisByEmergency.set(a.emergencyId, a);
      }
    }

    const assignmentsByEmergency = new Map<number, typeof allAssignments>();
    for (const asg of allAssignments) {
      const list = assignmentsByEmergency.get(asg.emergencyId) || [];
      list.push(asg);
      assignmentsByEmergency.set(asg.emergencyId, list);
    }

    const filtered = allRows.filter((row) => {
      if (includeDemo === "false" && row.isDemo) return false;
      if (mine === "true") {
        if (!req.user || row.userId !== req.user.id) return false;
      }
      if (activeOnly === "true") {
        if (
          row.status === "RESCUE_COMPLETED" ||
          row.status === "INCIDENT_CLOSED" ||
          row.status === "REJECTED"
        ) {
          return false;
        }
      }
      if (category && category !== "All" && row.category !== category) {
        return false;
      }
      if (priority && priority !== "All" && row.priority !== priority) {
        return false;
      }
      if (status && status !== "All" && row.status !== status) {
        return false;
      }
      if (search && search.trim()) {
        const q = search.trim().toLowerCase();
        const hay =
          `${row.emergencyCode} ${row.category} ${row.description} ${row.address}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 50));
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limitNum));
    const paged = filtered.slice((pageNum - 1) * limitNum, pageNum * limitNum);

    const isAdmin = req.user?.role === "admin";

    const enriched = paged.map((row) => {
      const analysis = analysisByEmergency.get(row.id) || null;
      const emgAsgs = assignmentsByEmergency.get(row.id) || [];
      const activeAsg = emgAsgs.filter((a) => a.status !== "CANCELLED");
      const assignedTeamNames = activeAsg
        .map((a) => (a.teamId ? teamMap.get(a.teamId)?.teamName : null))
        .filter(Boolean) as string[];

      const isOwner = req.user && row.userId === req.user.id;
      const isAssignedTeam =
        myTeam && activeAsg.some((a) => a.teamId === myTeam.id);

      const safeRow =
        isAdmin || isOwner || isAssignedTeam
          ? row
          : { ...row, contactInfo: "" };

      return {
        ...safeRow,
        aiAnalysis: analysis
          ? {
              ...analysis,
              keywords: (() => {
                try {
                  return JSON.parse(analysis.keywords);
                } catch {
                  return [];
                }
              })(),
            }
          : null,
        assignedTeamName: assignedTeamNames[0] || null,
        assignedTeamNames,
        latestAssignment: activeAsg[0] || null,
      };
    });

    return res.json({
      emergencies: enriched,
      pagination: { page: pageNum, limit: limitNum, total, totalPages },
    });
  } catch (err) {
    console.error("[EMERGENCY LIST ERROR]", err);
    return res
      .status(500)
      .json({ error: "Failed to load emergency requests." });
  }
});

router.get("/:id", optionalAuth, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: "Invalid emergency ID." });
    }

    const db = await getDb();
    const [emergency] = await db
      .select()
      .from(emergencyRequests)
      .where(eq(emergencyRequests.id, id));

    if (!emergency) {
      return res.status(404).json({ error: "Emergency request not found." });
    }

    const [analyses, asgs, updates, statusHist, medOps, teams, allShelters] =
      await Promise.all([
        db
          .select()
          .from(aiAnalysis)
          .where(eq(aiAnalysis.emergencyId, id))
          .orderBy(desc(aiAnalysis.createdAt)),
        db
          .select()
          .from(assignments)
          .where(eq(assignments.emergencyId, id))
          .orderBy(desc(assignments.assignedAt)),
        db
          .select()
          .from(rescueUpdates)
          .where(eq(rescueUpdates.emergencyId, id))
          .orderBy(desc(rescueUpdates.createdAt)),
        db
          .select()
          .from(emergencyStatusHistory)
          .where(eq(emergencyStatusHistory.emergencyId, id))
          .orderBy(desc(emergencyStatusHistory.createdAt)),
        db
          .select()
          .from(medicalOperations)
          .where(eq(medicalOperations.emergencyId, id)),
        db.select().from(rescueTeams),
        db.select().from(shelters),
      ]);

    const teamMap = new Map(teams.map((t) => [t.id, t]));
    const isAdmin = req.user?.role === "admin";
    const isOwner = req.user && emergency.userId === req.user.id;
    const myTeam =
      req.user?.role === "rescue_team"
        ? teams.find((t) => t.userId === req.user!.id)
        : undefined;
    const isAssignedTeam =
      myTeam &&
      asgs.some((a) => a.teamId === myTeam.id && a.status !== "CANCELLED");

    const safeEmergency =
      isAdmin || isOwner || isAssignedTeam
        ? emergency
        : { ...emergency, contactInfo: "" };

    // Smart Resource Allocation Recommendations
    const recommendedTeams = teams
      .map((t) => {
        const distanceKm = haversineDistanceKm(
          emergency.latitude,
          emergency.longitude,
          t.latitude,
          t.longitude
        );
        const skillMatch = t.skills
          .toLowerCase()
          .includes(emergency.category.toLowerCase());
        const capacityOk = t.capacity >= emergency.remainingCount;
        let score = 100 - Math.min(distanceKm * 4, 60);
        if (t.operationalStatus === "AVAILABLE" && t.availability === "available") {
          score += 25;
        } else if (t.availability === "deployed") {
          score -= 20;
        } else {
          score -= 60;
        }
        if (skillMatch) score += 20;
        if (capacityOk) score += 10;

        return {
          ...t,
          contact: isAdmin ? t.contact : "",
          distanceKm,
          skillMatch,
          capacityOk,
          suitabilityScore: Math.max(0, Math.round(score)),
        };
      })
      .sort((a, b) => b.suitabilityScore - a.suitabilityScore);

    const nearbyShelters = allShelters
      .map((s) => ({
        ...s,
        distanceKm: haversineDistanceKm(
          emergency.latitude,
          emergency.longitude,
          s.latitude,
          s.longitude
        ),
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm);

    const enrichedAssignments = asgs.map((a) => {
      const team = a.teamId ? teamMap.get(a.teamId) : null;
      return {
        ...a,
        team: team
          ? {
              id: team.id,
              teamName: team.teamName,
              leaderName: isAdmin || isAssignedTeam ? team.leaderName : "Assigned Unit",
              operationalStatus: team.operationalStatus,
              latitude: team.latitude,
              longitude: team.longitude,
              lastGpsUpdate: team.lastGpsUpdate,
            }
          : null,
      };
    });

    const enrichedUpdates = updates.map((u) => {
      const team = u.teamId ? teamMap.get(u.teamId) : null;
      return {
        ...u,
        teamName: team?.teamName || "Coordinator",
      };
    });

    const parsedAnalyses = analyses.map((a) => ({
      ...a,
      structuredResult: (() => {
        try {
          return a.structuredResult ? JSON.parse(a.structuredResult) : null;
        } catch {
          return null;
        }
      })(),
    }));

    return res.json({
      emergency: safeEmergency,
      aiAnalyses: parsedAnalyses,
      visionAnalyses: parsedAnalyses.filter(
        (a) => a.analysisType === "vision_damage"
      ),
      assignments: enrichedAssignments,
      rescueUpdates: enrichedUpdates,
      statusHistory: statusHist,
      medicalOperation: medOps[0] || null,
      recommendedTeams,
      nearbyShelters,
    });
  } catch (err) {
    console.error("[EMERGENCY DETAIL ERROR]", err);
    return res.status(500).json({ error: "Failed to load emergency details." });
  }
});

// Submit Rescue Operation Progress Update (Rescue Team or Admin)
router.post(
  "/:id/rescue-updates",
  requireAuth,
  requireRole("admin", "rescue_team"),
  rescueUpdateLimiter,
  async (req, res) => {
    try {
      const emergencyId = Number(req.params.id);
      if (!Number.isInteger(emergencyId) || emergencyId <= 0) {
        return res.status(400).json({ error: "Invalid emergency ID." });
      }

      const schema = z.object({
        assignmentId: z.coerce.number().int().positive().optional(),
        newlyRescued: z.coerce.number().int().min(0).max(10000).default(0),
        newlyInjured: z.coerce.number().int().min(0).max(10000).default(0),
        newlyMissing: z.coerce.number().int().min(0).max(10000).default(0),
        teamStatus: z.enum(TEAM_OPERATIONAL_STATUSES),
        notes: z.string().trim().max(1000).optional(),
        latitude: z.coerce.number().min(-90).max(90).nullable().optional(),
        longitude: z.coerce.number().min(-180).max(180).nullable().optional(),
        idempotencyKey: z.string().trim().max(120).optional(),
        allowAdminExceed: z.boolean().optional(),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error:
            parsed.error.issues[0]?.message ||
            "Invalid rescue progress update payload.",
        });
      }

      const result = await submitRescueProgressUpdate({
        emergencyId,
        userId: req.user!.id,
        userRole: req.user!.role,
        ...parsed.data,
      });

      return res.status(result.duplicate ? 200 : 201).json(result);
    } catch (err) {
      if (err instanceof HttpError) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      console.error("[RESCUE UPDATE ERROR]", err);
      return res
        .status(500)
        .json({ error: "Failed to submit rescue progress update." });
    }
  }
);

// Admin Reconciliation (explicitly adjust affectedPeople when rescued exceeds initial estimate)
router.patch(
  "/:id/reconcile",
  requireAuth,
  requireRole("admin"),
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      const schema = z.object({
        affectedPeople: z.coerce.number().int().min(1).max(10000),
        reason: z.string().trim().min(3).max(500),
      });
      const parsed = schema.safeParse(req.body);
      if (!Number.isInteger(id) || !parsed.success) {
        return res.status(400).json({ error: "Invalid reconciliation payload." });
      }

      const db = await getDb();
      const updated = await db.transaction(async (tx) => {
        const [emg] = await tx
          .select()
          .from(emergencyRequests)
          .where(eq(emergencyRequests.id, id));
        if (!emg) throw new HttpError(404, "Emergency not found.");

        if (parsed.data.affectedPeople < emg.rescuedCount) {
          throw new HttpError(
            400,
            `Affected count (${parsed.data.affectedPeople}) cannot be less than already rescued count (${emg.rescuedCount}).`
          );
        }

        const remaining = Math.max(
          parsed.data.affectedPeople - emg.rescuedCount,
          0
        );
        const pct = Math.min(
          100,
          Math.round((emg.rescuedCount / parsed.data.affectedPeople) * 100)
        );

        const [saved] = await tx
          .update(emergencyRequests)
          .set({
            affectedPeople: parsed.data.affectedPeople,
            remainingCount: remaining,
            rescueProgressPct: pct,
            reconciledByAdmin: true,
            updatedAt: new Date(),
          })
          .where(eq(emergencyRequests.id, id))
          .returning();

        await tx.insert(emergencyStatusHistory).values({
          emergencyId: id,
          previousStatus: emg.status,
          newStatus: emg.status,
          changedBy: req.user!.id,
          reason: `Admin affected-count reconciliation (${emg.affectedPeople} -> ${parsed.data.affectedPeople}): ${parsed.data.reason}`,
          isAdminOverride: true,
        });

        return saved;
      });

      broadcastEvent(WS_EVENTS.RESCUE_PROGRESS_UPDATED, {
        emergency: sanitizeEmergencyForPublic(updated),
      });

      return res.json({ emergency: updated });
    } catch (err) {
      if (err instanceof HttpError) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      console.error("[RECONCILE ERROR]", err);
      return res.status(500).json({ error: "Failed to reconcile counts." });
    }
  }
);

// Medical Rescue Coordination (separate from rescue completion)
router.patch(
  "/:id/medical",
  requireAuth,
  requireRole("admin", "rescue_team"),
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      const schema = z.object({
        injuredCount: z.coerce.number().int().min(0).max(10000).optional(),
        medicalUrgency: z.enum(MEDICAL_URGENCIES).optional(),
        ambulanceRequired: z.boolean().optional(),
        hospitalName: z.string().trim().max(200).optional(),
        hospitalAddress: z.string().trim().max(300).optional(),
        medicalStatus: z.enum(MEDICAL_OPERATION_STATUSES).optional(),
        confirmHandover: z.boolean().optional(),
        notes: z.string().trim().max(500).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!Number.isInteger(id) || !parsed.success) {
        return res
          .status(400)
          .json({ error: "Invalid medical coordination update." });
      }

      const db = await getDb();
      const [emg] = await db
        .select()
        .from(emergencyRequests)
        .where(eq(emergencyRequests.id, id));
      if (!emg) {
        return res.status(404).json({ error: "Emergency not found." });
      }

      if (
        parsed.data.medicalStatus === "PATIENT_HANDOVER_CONFIRMED" &&
        !parsed.data.confirmHandover
      ) {
        return res.status(400).json({
          error:
            "Patient handover cannot be marked confirmed without explicit handover confirmation.",
        });
      }

      const savedMed = await db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(medicalOperations)
          .where(eq(medicalOperations.emergencyId, id));

        const handoverConfirmed = Boolean(parsed.data.confirmHandover);
        const nextStatus = handoverConfirmed
          ? "PATIENT_HANDOVER_CONFIRMED"
          : parsed.data.medicalStatus || existing?.medicalStatus || "TRIAGE_NEEDED";

        if (!existing) {
          const [created] = await tx
            .insert(medicalOperations)
            .values({
              emergencyId: id,
              injuredCount: parsed.data.injuredCount ?? emg.injuredCount,
              medicalUrgency: parsed.data.medicalUrgency || "MODERATE",
              ambulanceRequired: parsed.data.ambulanceRequired ?? false,
              hospitalName: parsed.data.hospitalName || "",
              hospitalAddress: parsed.data.hospitalAddress || "",
              medicalStatus: nextStatus,
              handoverConfirmed,
              handoverConfirmedBy: handoverConfirmed ? req.user!.id : null,
              handoverConfirmedAt: handoverConfirmed ? new Date() : null,
              notes: parsed.data.notes || "",
              updatedBy: req.user!.id,
            })
            .returning();
          return created;
        }

        const [updated] = await tx
          .update(medicalOperations)
          .set({
            injuredCount: parsed.data.injuredCount ?? existing.injuredCount,
            medicalUrgency: parsed.data.medicalUrgency ?? existing.medicalUrgency,
            ambulanceRequired:
              parsed.data.ambulanceRequired ?? existing.ambulanceRequired,
            hospitalName: parsed.data.hospitalName ?? existing.hospitalName,
            hospitalAddress:
              parsed.data.hospitalAddress ?? existing.hospitalAddress,
            medicalStatus: nextStatus,
            handoverConfirmed: handoverConfirmed || existing.handoverConfirmed,
            handoverConfirmedBy: handoverConfirmed
              ? req.user!.id
              : existing.handoverConfirmedBy,
            handoverConfirmedAt: handoverConfirmed
              ? new Date()
              : existing.handoverConfirmedAt,
            notes: parsed.data.notes ?? existing.notes,
            updatedBy: req.user!.id,
            updatedAt: new Date(),
          })
          .where(eq(medicalOperations.id, existing.id))
          .returning();

        return updated;
      });

      broadcastEvent(WS_EVENTS.EMERGENCY_STATUS_UPDATED, {
        emergencyId: id,
        medicalOperation: savedMed,
      });

      return res.json({ medicalOperation: savedMed });
    } catch (err) {
      console.error("[MEDICAL OPS ERROR]", err);
      return res
        .status(500)
        .json({ error: "Failed to update medical operation." });
    }
  }
);

router.patch(
  "/:id/status",
  requireAuth,
  requireRole("admin", "rescue_team"),
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      const schema = z.object({
        status: z.enum(EMERGENCY_STATUSES),
        reason: z.string().trim().max(500).optional(),
        override: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!Number.isInteger(id) || !parsed.success) {
        return res
          .status(400)
          .json({ error: "Invalid emergency status update." });
      }

      const db = await getDb();
      const [existing] = await db
        .select()
        .from(emergencyRequests)
        .where(eq(emergencyRequests.id, id));

      if (!existing) {
        return res.status(404).json({ error: "Emergency request not found." });
      }

      // If rescue_team role, verify this team is actually assigned to this emergency
      if (req.user!.role === "rescue_team") {
        const [myTeam] = await db
          .select()
          .from(rescueTeams)
          .where(eq(rescueTeams.userId, req.user!.id));
        const teamAssignments = myTeam
          ? await db
              .select()
              .from(assignments)
              .where(eq(assignments.emergencyId, id))
          : [];
        const isAssigned = teamAssignments.some(
          (a) => myTeam && a.teamId === myTeam.id && a.status !== "CANCELLED"
        );
        if (!isAssigned) {
          return res.status(403).json({
            error:
              "Forbidden: your rescue team is not assigned to this emergency.",
          });
        }
      }

      const isAdminOverride =
        req.user!.role === "admin" && Boolean(parsed.data.override);

      if (
        !isAdminOverride &&
        !isValidEmergencyTransition(
          existing.status as EmergencyStatus,
          parsed.data.status
        )
      ) {
        return res.status(400).json({
          error: `Invalid emergency status transition from ${existing.status} to ${parsed.data.status}.`,
        });
      }

      const updated = await db.transaction(async (tx) => {
        const [row] = await tx
          .update(emergencyRequests)
          .set({ status: parsed.data.status, updatedAt: new Date() })
          .where(eq(emergencyRequests.id, id))
          .returning();

        await tx.insert(emergencyStatusHistory).values({
          emergencyId: id,
          previousStatus: existing.status,
          newStatus: parsed.data.status,
          changedBy: req.user!.id,
          reason:
            parsed.data.reason ||
            (isAdminOverride
              ? `Administrator override by ${req.user!.name}`
              : `Status updated by ${req.user!.name}`),
          isAdminOverride,
        });

        await insertNotificationSafe(tx, {
          userId: existing.userId,
          emergencyId: existing.id,
          message: `Status update for ${existing.emergencyCode}: now "${parsed.data.status}".`,
          type: "status_update",
          dedupeKey: `emg-${existing.id}-status-${parsed.data.status}-${Date.now()}`,
        });

        return row;
      });

      const publicEmg = sanitizeEmergencyForPublic(updated);
      broadcastEvent(WS_EVENTS.EMERGENCY_STATUS_UPDATED, {
        emergencyId: updated.id,
        emergency: publicEmg,
        previousStatus: existing.status,
        newStatus: updated.status,
      });

      if (updated.status === "RESCUE_COMPLETED") {
        broadcastEvent(WS_EVENTS.RESCUE_COMPLETED, { emergency: publicEmg });
      } else if (updated.status === "INCIDENT_CLOSED") {
        broadcastEvent(WS_EVENTS.INCIDENT_CLOSED, { emergency: publicEmg });
      }

      return res.json({ emergency: updated });
    } catch (err) {
      console.error("[EMERGENCY STATUS ERROR]", err);
      return res.status(500).json({ error: "Failed to update status." });
    }
  }
);

router.patch(
  "/:id/classification",
  requireAuth,
  requireRole("admin"),
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      const schema = z.object({
        category: z.enum(EMERGENCY_CATEGORIES),
        priority: z.enum(PRIORITY_LEVELS),
        explanation: z.string().trim().min(5).max(500).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!Number.isInteger(id) || !parsed.success) {
        return res
          .status(400)
          .json({ error: "Invalid classification override payload." });
      }

      const db = await getDb();
      const [existing] = await db
        .select()
        .from(emergencyRequests)
        .where(eq(emergencyRequests.id, id));
      if (!existing) {
        return res.status(404).json({ error: "Emergency request not found." });
      }

      const updated = await db.transaction(async (tx) => {
        const nextStatus =
          existing.status === "REPORTED" ? "UNDER_REVIEW" : existing.status;

        const [row] = await tx
          .update(emergencyRequests)
          .set({
            category: parsed.data.category,
            priority: parsed.data.priority,
            classificationMethod: "admin_override",
            status: nextStatus,
            updatedAt: new Date(),
          })
          .where(eq(emergencyRequests.id, id))
          .returning();

        await tx.insert(aiAnalysis).values({
          emergencyId: id,
          analysisType: "text_classification",
          category: parsed.data.category,
          priority: parsed.data.priority,
          affectedPeople: existing.affectedPeople,
          medicalRequired: false,
          keywords: "[]",
          explanation:
            parsed.data.explanation ||
            `Reviewed and corrected by Administrator (${req.user!.name}).`,
          classificationMethod: "admin_override",
          reviewedByAdmin: true,
        });

        if (nextStatus !== existing.status) {
          await tx.insert(emergencyStatusHistory).values({
            emergencyId: id,
            previousStatus: existing.status,
            newStatus: nextStatus,
            changedBy: req.user!.id,
            reason: "Verified by administrator during triage review.",
            isAdminOverride: false,
          });
        }

        await insertNotificationSafe(tx, {
          userId: existing.userId,
          emergencyId: id,
          message: `Your emergency ${existing.emergencyCode} has been verified by an administrator (Priority: ${parsed.data.priority}).`,
          type: "review",
          dedupeKey: `emg-${id}-verified-${parsed.data.priority}`,
        });

        return row;
      });

      broadcastEvent(WS_EVENTS.EMERGENCY_STATUS_UPDATED, {
        emergencyId: updated.id,
        emergency: sanitizeEmergencyForPublic(updated),
      });
      return res.json({ emergency: updated });
    } catch (err) {
      console.error("[CLASSIFICATION OVERRIDE ERROR]", err);
      return res
        .status(500)
        .json({ error: "Failed to override classification." });
    }
  }
);

export default router;
