import { Router } from "express";
import { and, desc, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db";
import {
  rescueTeams,
  volunteers,
  shelters,
  resources,
  assignments,
  emergencyRequests,
  emergencyStatusHistory,
  users,
  rescueUpdates,
} from "@shared/schema";
import {
  ASSIGNMENT_STATUSES,
  RESOURCE_AVAILABILITY,
  TEAM_AVAILABILITY,
  TEAM_OPERATIONAL_STATUSES,
  TEAM_TRANSITIONS,
  VOLUNTEER_AVAILABILITY,
  WS_EVENTS,
  type TeamOperationalStatus,
} from "@shared/constants";
import { requireAuth, requireRole, optionalAuth } from "../middleware/auth";
import { haversineDistanceKm } from "../utils/geo";
import { broadcastEvent } from "../services/realtime";
import {
  HttpError,
  insertNotificationSafe,
  sanitizeEmergencyForPublic,
} from "../services/rescueService";

const router = Router();

// Rescue Teams
router.get("/rescue-teams", optionalAuth, async (req, res) => {
  try {
    const db = await getDb();
    const teams = await db.select().from(rescueTeams);
    const isAdmin = req.user?.role === "admin";
    const sanitizeTeam = (t: typeof teams[number]) =>
      isAdmin || (req.user && t.userId === req.user.id)
        ? t
        : { ...t, contact: "" };

    const emergencyId = req.query.emergencyId
      ? Number(req.query.emergencyId)
      : null;

    if (emergencyId && Number.isInteger(emergencyId)) {
      const [emg] = await db
        .select()
        .from(emergencyRequests)
        .where(eq(emergencyRequests.id, emergencyId));

      if (emg) {
        const ranked = teams
          .map((t) => {
            const distanceKm = haversineDistanceKm(
              emg.latitude,
              emg.longitude,
              t.latitude,
              t.longitude
            );
            const skillMatch = t.skills
              .toLowerCase()
              .includes(emg.category.toLowerCase());
            const capacityOk = t.capacity >= emg.remainingCount;
            let score = 100 - Math.min(distanceKm * 4, 60);
            if (
              t.operationalStatus === "AVAILABLE" &&
              t.availability === "available"
            ) {
              score += 25;
            } else if (t.availability === "deployed") {
              score -= 20;
            } else {
              score -= 60;
            }
            if (skillMatch) score += 20;
            if (capacityOk) score += 10;

            return {
              ...sanitizeTeam(t),
              distanceKm,
              skillMatch,
              capacityOk,
              suitabilityScore: Math.max(0, Math.round(score)),
            };
          })
          .sort((a, b) => b.suitabilityScore - a.suitabilityScore);

        return res.json({ rescueTeams: ranked });
      }
    }

    return res.json({ rescueTeams: teams.map(sanitizeTeam) });
  } catch (err) {
    console.error("[RESCUE TEAMS GET ERROR]", err);
    return res.status(500).json({ error: "Failed to load rescue teams." });
  }
});

router.post(
  "/rescue-teams",
  requireAuth,
  requireRole("admin"),
  async (req, res) => {
    try {
      const schema = z.object({
        teamName: z.string().trim().min(2).max(120),
        leaderName: z.string().trim().min(2).max(100),
        contact: z.string().trim().min(5).max(50),
        latitude: z.coerce.number().min(-90).max(90),
        longitude: z.coerce.number().min(-180).max(180),
        capacity: z.coerce.number().int().min(1).max(500),
        skills: z.string().trim().min(2).max(300),
        availability: z.enum(TEAM_AVAILABILITY).default("available"),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res
          .status(400)
          .json({ error: parsed.error.issues[0]?.message || "Invalid team." });
      }

      const db = await getDb();
      const [created] = await db
        .insert(rescueTeams)
        .values({
          ...parsed.data,
          operationalStatus:
            parsed.data.availability === "available" ? "AVAILABLE" : "ASSIGNED",
          isDemo: false,
        })
        .returning();

      return res.status(201).json({ rescueTeam: created });
    } catch (err) {
      console.error("[RESCUE TEAM CREATE ERROR]", err);
      return res.status(500).json({ error: "Failed to create rescue team." });
    }
  }
);

router.patch(
  "/rescue-teams/:id/availability",
  requireAuth,
  requireRole("admin", "rescue_team"),
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      const schema = z.object({
        availability: z.enum(TEAM_AVAILABILITY),
        operationalStatus: z.enum(TEAM_OPERATIONAL_STATUSES).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!Number.isInteger(id) || !parsed.success) {
        return res.status(400).json({ error: "Invalid availability update." });
      }

      const db = await getDb();
      const [team] = await db
        .select()
        .from(rescueTeams)
        .where(eq(rescueTeams.id, id));
      if (!team) {
        return res.status(404).json({ error: "Rescue team not found." });
      }

      if (req.user!.role === "rescue_team" && team.userId !== req.user!.id) {
        return res
          .status(403)
          .json({ error: "You can only update your own team availability." });
      }

      const nextOp =
        parsed.data.operationalStatus ||
        (parsed.data.availability === "available"
          ? "AVAILABLE"
          : team.operationalStatus);

      const [updated] = await db
        .update(rescueTeams)
        .set({
          availability: parsed.data.availability,
          operationalStatus: nextOp,
          currentEmergencyId:
            nextOp === "AVAILABLE" ? null : team.currentEmergencyId,
        })
        .where(eq(rescueTeams.id, id))
        .returning();

      broadcastEvent(WS_EVENTS.TEAM_STATUS_UPDATED, { team: updated });
      return res.json({ rescueTeam: updated });
    } catch (err) {
      console.error("[TEAM AVAILABILITY ERROR]", err);
      return res.status(500).json({ error: "Failed to update team status." });
    }
  }
);

router.patch(
  "/rescue-teams/:id/location",
  requireAuth,
  requireRole("admin", "rescue_team"),
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      const schema = z.object({
        latitude: z.coerce.number().min(-90).max(90),
        longitude: z.coerce.number().min(-180).max(180),
      });
      const parsed = schema.safeParse(req.body);
      if (!Number.isInteger(id) || !parsed.success) {
        return res.status(400).json({ error: "Invalid GPS coordinates." });
      }

      const db = await getDb();
      const [team] = await db
        .select()
        .from(rescueTeams)
        .where(eq(rescueTeams.id, id));
      if (!team) {
        return res.status(404).json({ error: "Rescue team not found." });
      }
      if (req.user!.role === "rescue_team" && team.userId !== req.user!.id) {
        return res
          .status(403)
          .json({ error: "You can only update your own team GPS location." });
      }

      const [updated] = await db
        .update(rescueTeams)
        .set({
          latitude: parsed.data.latitude,
          longitude: parsed.data.longitude,
          lastGpsUpdate: new Date(),
        })
        .where(eq(rescueTeams.id, id))
        .returning();

      broadcastEvent(WS_EVENTS.TEAM_LOCATION_UPDATED, {
        teamId: updated.id,
        teamName: updated.teamName,
        latitude: updated.latitude,
        longitude: updated.longitude,
        lastGpsUpdate: updated.lastGpsUpdate,
      });

      return res.json({ rescueTeam: updated });
    } catch (err) {
      console.error("[TEAM LOCATION ERROR]", err);
      return res.status(500).json({ error: "Failed to update team location." });
    }
  }
);

// Volunteers
router.get(
  "/volunteers",
  requireAuth,
  requireRole("admin", "rescue_team"),
  async (_req, res) => {
    try {
      const db = await getDb();
      const rows = await db
        .select({
          id: volunteers.id,
          userId: volunteers.userId,
          skills: volunteers.skills,
          availability: volunteers.availability,
          location: volunteers.location,
          latitude: volunteers.latitude,
          longitude: volunteers.longitude,
          locationConsent: volunteers.locationConsent,
          isDemo: volunteers.isDemo,
          name: users.name,
          email: users.email,
          phone: users.phone,
        })
        .from(volunteers)
        .innerJoin(users, eq(volunteers.userId, users.id));

      return res.json({ volunteers: rows });
    } catch (err) {
      console.error("[VOLUNTEERS GET ERROR]", err);
      return res.status(500).json({ error: "Failed to load volunteers." });
    }
  }
);

router.patch(
  "/volunteers/me",
  requireAuth,
  requireRole("volunteer"),
  async (req, res) => {
    try {
      const schema = z.object({
        skills: z.string().trim().min(2).max(300).optional(),
        availability: z.enum(VOLUNTEER_AVAILABILITY).optional(),
        location: z.string().trim().min(2).max(200).optional(),
        latitude: z.coerce.number().min(-90).max(90).nullable().optional(),
        longitude: z.coerce.number().min(-180).max(180).nullable().optional(),
        locationConsent: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid volunteer profile update." });
      }

      const db = await getDb();
      const [existing] = await db
        .select()
        .from(volunteers)
        .where(eq(volunteers.userId, req.user!.id));

      if (!existing) {
        const [created] = await db
          .insert(volunteers)
          .values({
            userId: req.user!.id,
            skills: parsed.data.skills || "General Support",
            availability: parsed.data.availability || "available",
            location: parsed.data.location || "Not specified",
            latitude: parsed.data.latitude ?? null,
            longitude: parsed.data.longitude ?? null,
            locationConsent: parsed.data.locationConsent ?? false,
            isDemo: false,
          })
          .returning();
        return res.json({ volunteer: created });
      }

      const [updated] = await db
        .update(volunteers)
        .set(parsed.data)
        .where(eq(volunteers.id, existing.id))
        .returning();

      return res.json({ volunteer: updated });
    } catch (err) {
      console.error("[VOLUNTEER UPDATE ERROR]", err);
      return res
        .status(500)
        .json({ error: "Failed to update volunteer profile." });
    }
  }
);

// Assignments (Human-in-the-loop admin approval required)
router.post(
  "/assignments",
  requireAuth,
  requireRole("admin"),
  async (req, res) => {
    try {
      const schema = z.object({
        emergencyId: z.coerce.number().int().positive(),
        teamId: z.coerce.number().int().positive().nullable().optional(),
        volunteerId: z.coerce.number().int().positive().nullable().optional(),
        notes: z.string().trim().max(500).optional(),
        allowConcurrent: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success || (!parsed.data.teamId && !parsed.data.volunteerId)) {
        return res.status(400).json({
          error:
            "Provide an emergencyId and at least a rescue team or volunteer to assign.",
        });
      }

      const db = await getDb();
      const txResult = await db.transaction(async (tx) => {
        const [emergency] = await tx
          .select()
          .from(emergencyRequests)
          .where(eq(emergencyRequests.id, parsed.data.emergencyId));
        if (!emergency) {
          throw new HttpError(404, "Emergency request not found.");
        }
        if (
          emergency.status === "INCIDENT_CLOSED" ||
          emergency.status === "REJECTED"
        ) {
          throw new HttpError(
            400,
            `Cannot assign teams to a ${emergency.status} emergency.`
          );
        }

        let team: typeof rescueTeams.$inferSelect | null = null;
        if (parsed.data.teamId) {
          const [t] = await tx
            .select()
            .from(rescueTeams)
            .where(eq(rescueTeams.id, parsed.data.teamId));
          if (!t) throw new HttpError(404, "Rescue team not found.");
          team = t;

          // Prevent duplicate active assignment of the same team to the same emergency
          const existingSame = await tx
            .select()
            .from(assignments)
            .where(
              and(
                eq(assignments.emergencyId, emergency.id),
                eq(assignments.teamId, t.id),
                ne(assignments.status, "CANCELLED"),
                ne(assignments.status, "RESCUE_COMPLETED")
              )
            );
          if (existingSame.length > 0) {
            throw new HttpError(
              409,
              `${t.teamName} is already actively assigned to ${emergency.emergencyCode}.`
            );
          }

          // Prevent conflicting active assignment on another emergency unless explicitly permitted
          if (
            !parsed.data.allowConcurrent &&
            t.operationalStatus !== "AVAILABLE" &&
            t.currentEmergencyId !== null &&
            t.currentEmergencyId !== emergency.id
          ) {
            throw new HttpError(
              409,
              `${t.teamName} is currently busy (${t.operationalStatus}). Release the team or enable concurrent assignment.`
            );
          }
        }

        let volunteer: typeof volunteers.$inferSelect | null = null;
        if (parsed.data.volunteerId) {
          const [v] = await tx
            .select()
            .from(volunteers)
            .where(eq(volunteers.id, parsed.data.volunteerId));
          if (!v) throw new HttpError(404, "Volunteer not found.");
          volunteer = v;
        }

        const [created] = await tx
          .insert(assignments)
          .values({
            emergencyId: emergency.id,
            teamId: team?.id ?? null,
            volunteerId: volunteer?.id ?? null,
            assignedBy: req.user!.id,
            status: "ASSIGNED",
            notes: parsed.data.notes || "",
            isDemo: emergency.isDemo,
          })
          .returning();

        // Advance emergency to TEAM_ASSIGNED only if still REPORTED / UNDER_REVIEW
        let updatedEmergency = emergency;
        if (
          emergency.status === "REPORTED" ||
          emergency.status === "UNDER_REVIEW"
        ) {
          const [emgUpd] = await tx
            .update(emergencyRequests)
            .set({ status: "TEAM_ASSIGNED", updatedAt: new Date() })
            .where(eq(emergencyRequests.id, emergency.id))
            .returning();
          updatedEmergency = emgUpd;

          await tx.insert(emergencyStatusHistory).values({
            emergencyId: emergency.id,
            previousStatus: emergency.status,
            newStatus: "TEAM_ASSIGNED",
            changedBy: req.user!.id,
            reason: `Assigned ${team ? team.teamName : "Volunteer"} by ${req.user!.name}`,
            isAdminOverride: false,
          });
        }

        let updatedTeam = team;
        if (team) {
          const [tUpd] = await tx
            .update(rescueTeams)
            .set({
              availability: "deployed",
              operationalStatus: "ASSIGNED",
              currentEmergencyId: emergency.id,
            })
            .where(eq(rescueTeams.id, team.id))
            .returning();
          updatedTeam = tUpd;
        }
        if (volunteer) {
          await tx
            .update(volunteers)
            .set({ availability: "assigned" })
            .where(eq(volunteers.id, volunteer.id));
        }

        await insertNotificationSafe(tx, {
          userId: emergency.userId,
          emergencyId: emergency.id,
          message: `Rescue team assigned to ${emergency.emergencyCode}: ${team ? team.teamName : "Volunteer support"}.`,
          type: "assignment",
          dedupeKey: `asg-${created.id}-citizen`,
        });
        if (team?.userId) {
          await insertNotificationSafe(tx, {
            userId: team.userId,
            emergencyId: emergency.id,
            message: `Mission assigned: ${emergency.emergencyCode} (${emergency.priority} ${emergency.category}) at ${emergency.address}.`,
            type: "assignment",
            dedupeKey: `asg-${created.id}-team`,
          });
        }
        if (volunteer?.userId) {
          await insertNotificationSafe(tx, {
            userId: volunteer.userId,
            emergencyId: emergency.id,
            message: `Volunteer assignment: ${emergency.emergencyCode} (${emergency.category}) at ${emergency.address}.`,
            type: "assignment",
            dedupeKey: `asg-${created.id}-vol`,
          });
        }

        return { created, updatedEmergency, updatedTeam, team };
      });

      broadcastEvent(WS_EVENTS.TEAM_ASSIGNED, {
        assignment: txResult.created,
        emergencyId: txResult.updatedEmergency.id,
        emergency: sanitizeEmergencyForPublic(txResult.updatedEmergency),
        teamName: txResult.team?.teamName || null,
      });

      if (txResult.updatedTeam) {
        broadcastEvent(WS_EVENTS.TEAM_STATUS_UPDATED, {
          team: txResult.updatedTeam,
          emergencyId: txResult.updatedEmergency.id,
        });
      }

      return res.status(201).json({ assignment: txResult.created });
    } catch (err) {
      if (err instanceof HttpError) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      console.error("[ASSIGNMENT CREATE ERROR]", err);
      return res.status(500).json({ error: "Failed to assign rescue resource." });
    }
  }
);

router.get("/assignments", requireAuth, async (req, res) => {
  try {
    const db = await getDb();
    const [allAssignments, allEmergencies, allTeams, allUpdates, allVolunteers] =
      await Promise.all([
        db.select().from(assignments).orderBy(desc(assignments.assignedAt)),
        db.select().from(emergencyRequests),
        db.select().from(rescueTeams),
        db.select().from(rescueUpdates).orderBy(desc(rescueUpdates.createdAt)),
        db
          .select({
            id: volunteers.id,
            userId: volunteers.userId,
            name: users.name,
          })
          .from(volunteers)
          .innerJoin(users, eq(volunteers.userId, users.id)),
      ]);

    const emgMap = new Map(allEmergencies.map((e) => [e.id, e]));
    const teamMap = new Map(allTeams.map((t) => [t.id, t]));
    const volMap = new Map(allVolunteers.map((v) => [v.id, v]));
    const updatesByEmergency = new Map<number, typeof allUpdates>();
    for (const u of allUpdates) {
      const arr = updatesByEmergency.get(u.emergencyId) || [];
      arr.push(u);
      updatesByEmergency.set(u.emergencyId, arr);
    }

    let filtered = allAssignments;
    if (req.user!.role === "rescue_team") {
      const myTeam = allTeams.find((t) => t.userId === req.user!.id);
      filtered = myTeam
        ? allAssignments.filter((a) => a.teamId === myTeam.id)
        : [];
    } else if (req.user!.role === "volunteer") {
      const myVol = allVolunteers.find((v) => v.userId === req.user!.id);
      filtered = myVol
        ? allAssignments.filter((a) => a.volunteerId === myVol.id)
        : [];
    } else if (req.user!.role === "citizen") {
      filtered = allAssignments.filter((a) => {
        const emg = emgMap.get(a.emergencyId);
        return emg && emg.userId === req.user!.id;
      });
    }

    const enriched = filtered.map((a) => ({
      ...a,
      emergency: emgMap.get(a.emergencyId) || null,
      team: a.teamId ? teamMap.get(a.teamId) || null : null,
      volunteer: a.volunteerId ? volMap.get(a.volunteerId) || null : null,
      rescueUpdates: (updatesByEmergency.get(a.emergencyId) || []).slice(0, 15),
    }));

    return res.json({ assignments: enriched });
  } catch (err) {
    console.error("[ASSIGNMENTS LIST ERROR]", err);
    return res.status(500).json({ error: "Failed to load assignments." });
  }
});

router.patch(
  "/assignments/:id/status",
  requireAuth,
  requireRole("admin", "rescue_team", "volunteer"),
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      const schema = z.object({ status: z.enum(ASSIGNMENT_STATUSES) });
      const parsed = schema.safeParse(req.body);
      if (!Number.isInteger(id) || !parsed.success) {
        return res.status(400).json({ error: "Invalid assignment status." });
      }

      const db = await getDb();
      const txOut = await db.transaction(async (tx) => {
        const [asg] = await tx
          .select()
          .from(assignments)
          .where(eq(assignments.id, id));
        if (!asg) throw new HttpError(404, "Assignment not found.");

        if (req.user!.role === "rescue_team") {
          const [myTeam] = await tx
            .select()
            .from(rescueTeams)
            .where(eq(rescueTeams.userId, req.user!.id));
          if (!myTeam || asg.teamId !== myTeam.id) {
            throw new HttpError(403, "Not authorized for this assignment.");
          }
        } else if (req.user!.role === "volunteer") {
          const [myVol] = await tx
            .select()
            .from(volunteers)
            .where(eq(volunteers.userId, req.user!.id));
          if (!myVol || asg.volunteerId !== myVol.id) {
            throw new HttpError(403, "Not authorized for this assignment.");
          }
        }

        const currentOp = asg.status as TeamOperationalStatus;
        const allowed = TEAM_TRANSITIONS[currentOp] || [];
        if (
          req.user!.role !== "admin" &&
          parsed.data.status !== "CANCELLED" &&
          parsed.data.status !== asg.status &&
          !allowed.includes(parsed.data.status as TeamOperationalStatus)
        ) {
          throw new HttpError(
            400,
            `Invalid assignment status transition from ${asg.status} to ${parsed.data.status}.`
          );
        }

        const [updated] = await tx
          .update(assignments)
          .set({ status: parsed.data.status, updatedAt: new Date() })
          .where(eq(assignments.id, id))
          .returning();

        let updatedTeam: typeof rescueTeams.$inferSelect | null = null;
        if (asg.teamId) {
          const nextAvailability =
            parsed.data.status === "CANCELLED" ||
            parsed.data.status === "RETURNING"
              ? "available"
              : "deployed";
          const nextOpStatus =
            parsed.data.status === "CANCELLED" ? "AVAILABLE" : parsed.data.status;
          const [tUpd] = await tx
            .update(rescueTeams)
            .set({
              availability: nextAvailability,
              operationalStatus: nextOpStatus,
              currentEmergencyId:
                nextOpStatus === "AVAILABLE" ? null : asg.emergencyId,
            })
            .where(eq(rescueTeams.id, asg.teamId))
            .returning();
          updatedTeam = tUpd;
        }

        if (
          asg.volunteerId &&
          (parsed.data.status === "RESCUE_COMPLETED" ||
            parsed.data.status === "CANCELLED")
        ) {
          await tx
            .update(volunteers)
            .set({ availability: "available" })
            .where(eq(volunteers.id, asg.volunteerId));
        }

        // Sync emergency status cleanly across ALL active teams
        const [emergency] = await tx
          .select()
          .from(emergencyRequests)
          .where(eq(emergencyRequests.id, asg.emergencyId));

        let updatedEmergency = emergency;
        if (emergency) {
          const activeAsgs = await tx
            .select()
            .from(assignments)
            .where(
              and(
                eq(assignments.emergencyId, emergency.id),
                ne(assignments.status, "CANCELLED")
              )
            );
          const allDone =
            activeAsgs.length > 0 &&
            activeAsgs.every(
              (a) =>
                a.status === "RESCUE_COMPLETED" || a.status === "RETURNING"
            );

          let nextEmgStatus = emergency.status;
          if (parsed.data.status === "DISPATCHED" && (emergency.status === "TEAM_ASSIGNED" || emergency.status === "REPORTED")) {
            nextEmgStatus = "TEAM_DISPATCHED";
          } else if (parsed.data.status === "ARRIVED" && ["TEAM_ASSIGNED", "TEAM_DISPATCHED"].includes(emergency.status)) {
            nextEmgStatus = "TEAM_ARRIVED";
          } else if (parsed.data.status === "RESCUE_IN_PROGRESS" && ["TEAM_ASSIGNED", "TEAM_DISPATCHED", "TEAM_ARRIVED"].includes(emergency.status)) {
            nextEmgStatus = "RESCUE_IN_PROGRESS";
          } else if (parsed.data.status === "RESCUE_COMPLETED" && allDone) {
            nextEmgStatus = "RESCUE_COMPLETED";
          }

          if (nextEmgStatus !== emergency.status) {
            const [eUpd] = await tx
              .update(emergencyRequests)
              .set({ status: nextEmgStatus, updatedAt: new Date() })
              .where(eq(emergencyRequests.id, emergency.id))
              .returning();
            updatedEmergency = eUpd;

            await tx.insert(emergencyStatusHistory).values({
              emergencyId: emergency.id,
              previousStatus: emergency.status,
              newStatus: nextEmgStatus,
              changedBy: req.user!.id,
              reason: `Assignment #${id} moved to ${parsed.data.status}`,
              isAdminOverride: false,
            });

            await insertNotificationSafe(tx, {
              userId: emergency.userId,
              emergencyId: emergency.id,
              message: `Rescue team updated ${emergency.emergencyCode}: ${parsed.data.status} (Emergency: ${nextEmgStatus}).`,
              type: "status_update",
              dedupeKey: `asg-${id}-emg-${nextEmgStatus}`,
            });
          }
        }

        return { updated, updatedTeam, updatedEmergency, previousEmergencyStatus: emergency?.status };
      });

      if (txOut.updatedTeam) {
        broadcastEvent(WS_EVENTS.TEAM_STATUS_UPDATED, {
          team: txOut.updatedTeam,
          emergencyId: txOut.updated.emergencyId,
        });
      }

      if (
        txOut.updatedEmergency &&
        txOut.updatedEmergency.status !== txOut.previousEmergencyStatus
      ) {
        const publicEmg = sanitizeEmergencyForPublic(txOut.updatedEmergency);
        broadcastEvent(WS_EVENTS.EMERGENCY_STATUS_UPDATED, {
          emergencyId: publicEmg.id,
          emergency: publicEmg,
          newStatus: publicEmg.status,
        });
        if (publicEmg.status === "RESCUE_COMPLETED") {
          broadcastEvent(WS_EVENTS.RESCUE_COMPLETED, { emergency: publicEmg });
        }
      }

      return res.json({ assignment: txOut.updated });
    } catch (err) {
      if (err instanceof HttpError) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      console.error("[ASSIGNMENT STATUS ERROR]", err);
      return res
        .status(500)
        .json({ error: "Failed to update assignment status." });
    }
  }
);

// Shelters
router.get("/shelters", async (req, res) => {
  try {
    const db = await getDb();
    const list = await db.select().from(shelters);
    const lat = req.query.lat ? Number(req.query.lat) : null;
    const lng = req.query.lng ? Number(req.query.lng) : null;

    if (
      lat !== null &&
      lng !== null &&
      !Number.isNaN(lat) &&
      !Number.isNaN(lng)
    ) {
      const withDist = list
        .map((s) => ({
          ...s,
          distanceKm: haversineDistanceKm(lat, lng, s.latitude, s.longitude),
        }))
        .sort((a, b) => a.distanceKm - b.distanceKm);
      return res.json({ shelters: withDist });
    }

    return res.json({ shelters: list });
  } catch (err) {
    console.error("[SHELTERS GET ERROR]", err);
    return res.status(500).json({ error: "Failed to load shelters." });
  }
});

router.post(
  "/shelters",
  requireAuth,
  requireRole("admin"),
  async (req, res) => {
    try {
      const schema = z.object({
        shelterName: z.string().trim().min(2).max(150),
        address: z.string().trim().min(3).max(250),
        latitude: z.coerce.number().min(-90).max(90),
        longitude: z.coerce.number().min(-180).max(180),
        capacity: z.coerce.number().int().min(1).max(50000),
        availableCapacity: z.coerce.number().int().min(0).max(50000),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid shelter fields." });
      }
      const db = await getDb();
      const [created] = await db
        .insert(shelters)
        .values({ ...parsed.data, isDemo: false })
        .returning();
      return res.status(201).json({ shelter: created });
    } catch (err) {
      console.error("[SHELTER CREATE ERROR]", err);
      return res.status(500).json({ error: "Failed to create shelter." });
    }
  }
);

router.patch(
  "/shelters/:id",
  requireAuth,
  requireRole("admin"),
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      const schema = z.object({
        availableCapacity: z.coerce.number().int().min(0).max(50000),
      });
      const parsed = schema.safeParse(req.body);
      if (!Number.isInteger(id) || !parsed.success) {
        return res.status(400).json({ error: "Invalid shelter capacity." });
      }
      const db = await getDb();
      const [updated] = await db
        .update(shelters)
        .set({ availableCapacity: parsed.data.availableCapacity })
        .where(eq(shelters.id, id))
        .returning();
      if (!updated) return res.status(404).json({ error: "Shelter not found." });
      return res.json({ shelter: updated });
    } catch (err) {
      console.error("[SHELTER UPDATE ERROR]", err);
      return res.status(500).json({ error: "Failed to update shelter." });
    }
  }
);

// Resources
router.get("/resources", async (_req, res) => {
  try {
    const db = await getDb();
    const list = await db.select().from(resources);
    return res.json({ resources: list });
  } catch (err) {
    console.error("[RESOURCES GET ERROR]", err);
    return res.status(500).json({ error: "Failed to load resources." });
  }
});

router.post(
  "/resources",
  requireAuth,
  requireRole("admin"),
  async (req, res) => {
    try {
      const schema = z.object({
        resourceName: z.string().trim().min(2).max(150),
        resourceType: z.string().trim().min(2).max(80),
        quantity: z.coerce.number().int().min(0).max(100000),
        location: z.string().trim().min(2).max(200),
        latitude: z.coerce.number().min(-90).max(90).optional(),
        longitude: z.coerce.number().min(-180).max(180).optional(),
        availability: z.enum(RESOURCE_AVAILABILITY).default("available"),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid resource payload." });
      }
      const db = await getDb();
      const [created] = await db
        .insert(resources)
        .values({ ...parsed.data, isDemo: false })
        .returning();
      return res.status(201).json({ resource: created });
    } catch (err) {
      console.error("[RESOURCE CREATE ERROR]", err);
      return res.status(500).json({ error: "Failed to create resource." });
    }
  }
);

// Consolidated Live Rescue Map payload
router.get("/map/data", optionalAuth, async (req, res) => {
  try {
    const db = await getDb();
    const [emgs, teams, allShelters, allResources, allAssignments, vols] =
      await Promise.all([
        db
          .select()
          .from(emergencyRequests)
          .orderBy(desc(emergencyRequests.createdAt)),
        db.select().from(rescueTeams),
        db.select().from(shelters),
        db.select().from(resources),
        db
          .select()
          .from(assignments)
          .orderBy(desc(assignments.assignedAt)),
        db
          .select({
            id: volunteers.id,
            skills: volunteers.skills,
            availability: volunteers.availability,
            location: volunteers.location,
            latitude: volunteers.latitude,
            longitude: volunteers.longitude,
            locationConsent: volunteers.locationConsent,
            isDemo: volunteers.isDemo,
            name: users.name,
          })
          .from(volunteers)
          .innerJoin(users, eq(volunteers.userId, users.id)),
      ]);

    const isAdmin = req.user?.role === "admin";
    const teamMap = new Map(teams.map((t) => [t.id, t]));
    const emgMap = new Map(emgs.map((e) => [e.id, e]));
    const asgMap = new Map<number, string[]>();
    for (const a of allAssignments) {
      if (a.status !== "CANCELLED" && a.teamId) {
        const t = teamMap.get(a.teamId);
        if (t) {
          const list = asgMap.get(a.emergencyId) || [];
          if (!list.includes(t.teamName)) list.push(t.teamName);
          asgMap.set(a.emergencyId, list);
        }
      }
    }

    const consentedVolunteers = vols.filter(
      (v) => v.locationConsent && v.latitude !== null && v.longitude !== null
    );

    return res.json({
      emergencies: emgs.map((e) => ({
        ...sanitizeEmergencyForPublic(e),
        contactInfo: isAdmin || (req.user && e.userId === req.user.id) ? e.contactInfo : "",
        assignedTeamName: (asgMap.get(e.id) || [])[0] || null,
        assignedTeamNames: asgMap.get(e.id) || [],
      })),
      rescueTeams: teams.map((t) => {
        const curEmg = t.currentEmergencyId
          ? emgMap.get(t.currentEmergencyId)
          : null;
        return {
          ...t,
          contact: isAdmin ? t.contact : "",
          assignedEmergencyCode: curEmg?.emergencyCode || null,
          assignedEmergencyProgressPct: curEmg?.rescueProgressPct ?? null,
        };
      }),
      volunteers: consentedVolunteers,
      shelters: allShelters,
      resources: allResources.filter(
        (r) => r.latitude !== null && r.longitude !== null
      ),
    });
  } catch (err) {
    console.error("[MAP DATA ERROR]", err);
    return res.status(500).json({ error: "Failed to load map data." });
  }
});

export default router;
