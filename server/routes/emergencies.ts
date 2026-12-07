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
  notifications,
} from "@shared/schema";
import {
  EMERGENCY_CATEGORIES,
  EMERGENCY_STATUSES,
  PRIORITY_LEVELS,
} from "@shared/constants";
import { requireAuth, requireRole, optionalAuth } from "../middleware/auth";
import { imageUpload } from "../middleware/upload";
import { classifyEmergencyText } from "../services/aiService";
import { haversineDistanceKm } from "../utils/geo";
import { broadcastEvent } from "../services/realtime";

const router = Router();

const sosLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many SOS submissions. Please wait before retrying." },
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
    // Support both multipart/form-data (with optional image) and application/json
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

      const [created] = await db
        .insert(emergencyRequests)
        .values({
          emergencyCode: generateEmergencyCode(),
          userId: req.user!.id,
          category: data.category,
          description: data.description,
          priority: aiResult.priority,
          classificationMethod: aiResult.classificationMethod,
          affectedPeople: finalAffected,
          contactInfo: data.contactInfo,
          latitude: data.latitude,
          longitude: data.longitude,
          address: data.address,
          imageUrl,
          status: "Submitted",
          reportedAt: validReportedAt,
          isDemo: false,
        })
        .returning();

      const [analysisRecord] = await db
        .insert(aiAnalysis)
        .values({
          emergencyId: created.id,
          analysisType: "text_classification",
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

      // Create notifications for citizen and administrators
      await db.insert(notifications).values({
        userId: req.user!.id,
        emergencyId: created.id,
        message: `Emergency ${created.emergencyCode} (${created.category} - ${created.priority}) submitted and queued for triage.`,
        type: "submitted",
        isRead: false,
      });

      const admins = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.role, "admin"));

      if (admins.length > 0) {
        await db.insert(notifications).values(
          admins.map((a) => ({
            userId: a.id,
            emergencyId: created.id,
            message: `New ${created.priority} SOS (${created.emergencyCode}): ${created.category} at ${created.address}.`,
            type: "sos_alert",
            isRead: false,
          }))
        );
      }

      broadcastEvent("emergency:created", {
        emergency: created,
        aiAnalysis: analysisRecord,
      });

      return res.status(201).json({
        emergency: created,
        aiAnalysis: {
          ...analysisRecord,
          keywords: aiResult.keywords,
          modelLabel: aiResult.modelLabel,
        },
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
    } = req.query as Record<string, string | undefined>;

    const allRows = await db
      .select()
      .from(emergencyRequests)
      .orderBy(desc(emergencyRequests.createdAt));

    const allAnalyses = await db
      .select()
      .from(aiAnalysis)
      .orderBy(desc(aiAnalysis.createdAt));

    const allAssignments = await db
      .select()
      .from(assignments)
      .orderBy(desc(assignments.assignedAt));

    const allTeams = await db.select().from(rescueTeams);
    const teamMap = new Map(allTeams.map((t) => [t.id, t]));

    const analysisByEmergency = new Map<number, typeof allAnalyses[number]>();
    for (const a of allAnalyses) {
      if (a.emergencyId && !analysisByEmergency.has(a.emergencyId)) {
        analysisByEmergency.set(a.emergencyId, a);
      }
    }

    const assignmentByEmergency = new Map<
      number,
      { assignment: typeof allAssignments[number]; teamName: string | null }
    >();
    for (const asg of allAssignments) {
      if (!assignmentByEmergency.has(asg.emergencyId)) {
        const team = asg.teamId ? teamMap.get(asg.teamId) : undefined;
        assignmentByEmergency.set(asg.emergencyId, {
          assignment: asg,
          teamName: team?.teamName ?? null,
        });
      }
    }

    const filtered = allRows.filter((row) => {
      if (includeDemo === "false" && row.isDemo) return false;
      if (mine === "true") {
        if (!req.user || row.userId !== req.user.id) return false;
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

    const enriched = filtered.map((row) => {
      const analysis = analysisByEmergency.get(row.id) || null;
      const asg = assignmentByEmergency.get(row.id) || null;
      return {
        ...row,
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
        assignedTeamName: asg?.teamName || null,
        latestAssignment: asg?.assignment || null,
      };
    });

    return res.json({ emergencies: enriched });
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

    const analyses = await db
      .select()
      .from(aiAnalysis)
      .where(eq(aiAnalysis.emergencyId, id))
      .orderBy(desc(aiAnalysis.createdAt));

    const asgs = await db
      .select()
      .from(assignments)
      .where(eq(assignments.emergencyId, id))
      .orderBy(desc(assignments.assignedAt));

    const teams = await db.select().from(rescueTeams);
    const allShelters = await db.select().from(shelters);

    // Smart Resource Allocation Recommendations (distance + availability + capacity + skill match)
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
        const capacityOk = t.capacity >= emergency.affectedPeople;
        let score = 100 - Math.min(distanceKm * 4, 60);
        if (t.availability === "available") score += 25;
        else if (t.availability === "deployed") score -= 20;
        else score -= 60;
        if (skillMatch) score += 20;
        if (capacityOk) score += 10;

        return {
          ...t,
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

    return res.json({
      emergency,
      aiAnalyses: analyses,
      assignments: asgs,
      recommendedTeams,
      nearbyShelters,
    });
  } catch (err) {
    console.error("[EMERGENCY DETAIL ERROR]", err);
    return res.status(500).json({ error: "Failed to load emergency details." });
  }
});

router.patch(
  "/:id/status",
  requireAuth,
  requireRole("admin", "rescue_team"),
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      const schema = z.object({
        status: z.enum(EMERGENCY_STATUSES),
      });
      const parsed = schema.safeParse(req.body);
      if (!Number.isInteger(id) || !parsed.success) {
        return res.status(400).json({ error: "Invalid emergency status update." });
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
          (a) => myTeam && a.teamId === myTeam.id
        );
        if (!isAssigned) {
          return res.status(403).json({
            error: "Forbidden: your rescue team is not assigned to this emergency.",
          });
        }
      }

      const [updated] = await db
        .update(emergencyRequests)
        .set({ status: parsed.data.status, updatedAt: new Date() })
        .where(eq(emergencyRequests.id, id))
        .returning();

      await db.insert(notifications).values({
        userId: existing.userId,
        emergencyId: existing.id,
        message: `Status update for ${existing.emergencyCode}: now "${parsed.data.status}".`,
        type: "status_update",
        isRead: false,
      });

      broadcastEvent("emergency:updated", { emergency: updated });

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

      const [updated] = await db
        .update(emergencyRequests)
        .set({
          category: parsed.data.category,
          priority: parsed.data.priority,
          classificationMethod: "admin_override",
          updatedAt: new Date(),
        })
        .where(eq(emergencyRequests.id, id))
        .returning();

      await db.insert(aiAnalysis).values({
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

      await db.insert(notifications).values({
        userId: existing.userId,
        emergencyId: id,
        message: `Your emergency ${existing.emergencyCode} has been reviewed by an administrator (Priority: ${parsed.data.priority}).`,
        type: "review",
        isRead: false,
      });

      broadcastEvent("emergency:updated", { emergency: updated });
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
