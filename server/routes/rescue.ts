import { Router } from "express";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "../db";
import {
  rescueTeams,
  volunteers,
  shelters,
  resources,
  assignments,
  emergencyRequests,
  users,
  notifications,
} from "@shared/schema";
import {
  ASSIGNMENT_STATUSES,
  RESOURCE_AVAILABILITY,
  TEAM_AVAILABILITY,
  VOLUNTEER_AVAILABILITY,
} from "@shared/constants";
import { requireAuth, requireRole, optionalAuth } from "../middleware/auth";
import { haversineDistanceKm } from "../utils/geo";
import { broadcastEvent } from "../services/realtime";

const router = Router();

// Rescue Teams
router.get("/rescue-teams", optionalAuth, async (req, res) => {
  try {
    const db = await getDb();
    const teams = await db.select().from(rescueTeams);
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
            const capacityOk = t.capacity >= emg.affectedPeople;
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

        return res.json({ rescueTeams: ranked });
      }
    }

    return res.json({ rescueTeams: teams });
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
        .values({ ...parsed.data, isDemo: false })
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
      const schema = z.object({ availability: z.enum(TEAM_AVAILABILITY) });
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

      const [updated] = await db
        .update(rescueTeams)
        .set({ availability: parsed.data.availability })
        .where(eq(rescueTeams.id, id))
        .returning();

      broadcastEvent("team:updated", { rescueTeam: updated });
      return res.json({ rescueTeam: updated });
    } catch (err) {
      console.error("[TEAM AVAILABILITY ERROR]", err);
      return res.status(500).json({ error: "Failed to update team status." });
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
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success || (!parsed.data.teamId && !parsed.data.volunteerId)) {
        return res.status(400).json({
          error:
            "Provide an emergencyId and at least a rescue team or volunteer to assign.",
        });
      }

      const db = await getDb();
      const [emergency] = await db
        .select()
        .from(emergencyRequests)
        .where(eq(emergencyRequests.id, parsed.data.emergencyId));
      if (!emergency) {
        return res.status(404).json({ error: "Emergency request not found." });
      }

      let team = null;
      if (parsed.data.teamId) {
        [team] = await db
          .select()
          .from(rescueTeams)
          .where(eq(rescueTeams.id, parsed.data.teamId));
        if (!team) {
          return res.status(404).json({ error: "Rescue team not found." });
        }
      }

      let volunteer = null;
      if (parsed.data.volunteerId) {
        [volunteer] = await db
          .select()
          .from(volunteers)
          .where(eq(volunteers.id, parsed.data.volunteerId));
        if (!volunteer) {
          return res.status(404).json({ error: "Volunteer not found." });
        }
      }

      const [created] = await db
        .insert(assignments)
        .values({
          emergencyId: emergency.id,
          teamId: team?.id ?? null,
          volunteerId: volunteer?.id ?? null,
          assignedBy: req.user!.id,
          status: "Assigned",
          notes: parsed.data.notes || "",
          isDemo: emergency.isDemo,
        })
        .returning();

      await db
        .update(emergencyRequests)
        .set({ status: "Assigned", updatedAt: new Date() })
        .where(eq(emergencyRequests.id, emergency.id));

      if (team) {
        await db
          .update(rescueTeams)
          .set({ availability: "deployed" })
          .where(eq(rescueTeams.id, team.id));
      }
      if (volunteer) {
        await db
          .update(volunteers)
          .set({ availability: "assigned" })
          .where(eq(volunteers.id, volunteer.id));
      }

      // Notify Citizen, Rescue Team, and Volunteer
      const notifValues = [
        {
          userId: emergency.userId,
          emergencyId: emergency.id,
          message: `Rescue response assigned for ${emergency.emergencyCode}: ${team ? team.teamName : "Volunteer support"} is coordinating response.`,
          type: "assignment",
          isRead: false,
        },
      ];
      if (team?.userId) {
        notifValues.push({
          userId: team.userId,
          emergencyId: emergency.id,
          message: `Mission assigned: ${emergency.emergencyCode} (${emergency.priority} ${emergency.category}) at ${emergency.address}.`,
          type: "assignment",
          isRead: false,
        });
      }
      if (volunteer?.userId) {
        notifValues.push({
          userId: volunteer.userId,
          emergencyId: emergency.id,
          message: `Volunteer assignment: ${emergency.emergencyCode} (${emergency.category}) at ${emergency.address}.`,
          type: "assignment",
          isRead: false,
        });
      }
      await db.insert(notifications).values(notifValues);

      broadcastEvent("assignment:created", {
        assignment: created,
        emergencyId: emergency.id,
        teamName: team?.teamName || null,
      });

      return res.status(201).json({ assignment: created });
    } catch (err) {
      console.error("[ASSIGNMENT CREATE ERROR]", err);
      return res.status(500).json({ error: "Failed to assign rescue resource." });
    }
  }
);

router.get("/assignments", requireAuth, async (req, res) => {
  try {
    const db = await getDb();
    const allAssignments = await db
      .select()
      .from(assignments)
      .orderBy(desc(assignments.assignedAt));
    const allEmergencies = await db.select().from(emergencyRequests);
    const allTeams = await db.select().from(rescueTeams);
    const allVolunteers = await db
      .select({
        id: volunteers.id,
        userId: volunteers.userId,
        name: users.name,
      })
      .from(volunteers)
      .innerJoin(users, eq(volunteers.userId, users.id));

    const emgMap = new Map(allEmergencies.map((e) => [e.id, e]));
    const teamMap = new Map(allTeams.map((t) => [t.id, t]));
    const volMap = new Map(allVolunteers.map((v) => [v.id, v]));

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
      const [asg] = await db
        .select()
        .from(assignments)
        .where(eq(assignments.id, id));
      if (!asg) {
        return res.status(404).json({ error: "Assignment not found." });
      }

      if (req.user!.role === "rescue_team") {
        const [myTeam] = await db
          .select()
          .from(rescueTeams)
          .where(eq(rescueTeams.userId, req.user!.id));
        if (!myTeam || asg.teamId !== myTeam.id) {
          return res.status(403).json({ error: "Not authorized for this assignment." });
        }
      } else if (req.user!.role === "volunteer") {
        const [myVol] = await db
          .select()
          .from(volunteers)
          .where(eq(volunteers.userId, req.user!.id));
        if (!myVol || asg.volunteerId !== myVol.id) {
          return res.status(403).json({ error: "Not authorized for this assignment." });
        }
      }

      const [updated] = await db
        .update(assignments)
        .set({ status: parsed.data.status })
        .where(eq(assignments.id, id))
        .returning();

      // Sync emergency status cleanly
      const [emergency] = await db
        .select()
        .from(emergencyRequests)
        .where(eq(emergencyRequests.id, asg.emergencyId));

      if (emergency) {
        let nextEmgStatus = emergency.status;
        if (
          parsed.data.status === "En Route" ||
          parsed.data.status === "On Site"
        ) {
          nextEmgStatus = "Rescue in Progress";
        } else if (parsed.data.status === "Completed") {
          nextEmgStatus = "Resolved";
          if (asg.teamId) {
            await db
              .update(rescueTeams)
              .set({ availability: "available" })
              .where(eq(rescueTeams.id, asg.teamId));
          }
          if (asg.volunteerId) {
            await db
              .update(volunteers)
              .set({ availability: "available" })
              .where(eq(volunteers.id, asg.volunteerId));
          }
        }

        if (nextEmgStatus !== emergency.status) {
          await db
            .update(emergencyRequests)
            .set({ status: nextEmgStatus, updatedAt: new Date() })
            .where(eq(emergencyRequests.id, emergency.id));

          await db.insert(notifications).values({
            userId: emergency.userId,
            emergencyId: emergency.id,
            message: `Rescue team updated ${emergency.emergencyCode}: ${parsed.data.status} (Status: ${nextEmgStatus}).`,
            type: "status_update",
            isRead: false,
          });
        }
      }

      broadcastEvent("emergency:updated", {
        emergencyId: asg.emergencyId,
        assignment: updated,
      });

      return res.json({ assignment: updated });
    } catch (err) {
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
router.get("/map/data", optionalAuth, async (_req, res) => {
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

    const teamMap = new Map(teams.map((t) => [t.id, t]));
    const asgMap = new Map<number, string>();
    for (const a of allAssignments) {
      if (!asgMap.has(a.emergencyId) && a.teamId) {
        const t = teamMap.get(a.teamId);
        if (t) asgMap.set(a.emergencyId, t.teamName);
      }
    }

    const consentedVolunteers = vols.filter(
      (v) => v.locationConsent && v.latitude !== null && v.longitude !== null
    );

    return res.json({
      emergencies: emgs.map((e) => ({
        ...e,
        assignedTeamName: asgMap.get(e.id) || null,
      })),
      rescueTeams: teams,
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
