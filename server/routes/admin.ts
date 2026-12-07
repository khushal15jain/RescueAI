import { Router } from "express";
import { desc } from "drizzle-orm";
import { getDb, getDbMode } from "../db";
import { seedDemoData } from "../db/seed";
import {
  emergencyRequests,
  rescueTeams,
  volunteers,
  shelters,
  resources,
  aiAnalysis,
} from "@shared/schema";
import { requireAuth, requireRole } from "../middleware/auth";
import { getAiConfigStatus } from "../services/aiService";

const router = Router();

router.use(requireAuth, requireRole("admin"));

router.get("/statistics", async (_req, res) => {
  try {
    const db = await getDb();
    const [allEmergencies, allTeams, allVolunteers, allShelters, allResources] =
      await Promise.all([
        db.select().from(emergencyRequests),
        db.select().from(rescueTeams),
        db.select().from(volunteers),
        db.select().from(shelters),
        db.select().from(resources),
      ]);

    const totalEmergencies = allEmergencies.length;
    const criticalEmergencies = allEmergencies.filter(
      (e) => e.priority === "Critical" && e.status !== "Resolved" && e.status !== "Rejected"
    ).length;
    const highPriorityEmergencies = allEmergencies.filter(
      (e) => e.priority === "High" && e.status !== "Resolved" && e.status !== "Rejected"
    ).length;
    const activeRescueTeams = allTeams.filter(
      (t) => t.availability === "available" || t.availability === "deployed"
    ).length;
    const availableVolunteers = allVolunteers.filter(
      (v) => v.availability === "available"
    ).length;
    const resolvedRequests = allEmergencies.filter(
      (e) => e.status === "Resolved"
    ).length;
    const pendingRequests = allEmergencies.filter(
      (e) =>
        e.status === "Submitted" ||
        e.status === "Under Review" ||
        e.status === "Assigned" ||
        e.status === "Rescue in Progress"
    ).length;

    const realSubmissionsCount = allEmergencies.filter((e) => !e.isDemo).length;
    const demoSubmissionsCount = allEmergencies.filter((e) => e.isDemo).length;

    return res.json({
      statistics: {
        totalEmergencies,
        criticalEmergencies,
        highPriorityEmergencies,
        activeRescueTeams,
        totalRescueTeams: allTeams.length,
        availableVolunteers,
        totalVolunteers: allVolunteers.length,
        resolvedRequests,
        pendingRequests,
        totalShelters: allShelters.length,
        totalResources: allResources.length,
        realSubmissionsCount,
        demoSubmissionsCount,
      },
    });
  } catch (err) {
    console.error("[ADMIN STATS ERROR]", err);
    return res.status(500).json({ error: "Failed to load admin statistics." });
  }
});

router.get("/analytics", async (_req, res) => {
  try {
    const db = await getDb();
    const [allEmergencies, analyses] = await Promise.all([
      db.select().from(emergencyRequests),
      db.select().from(aiAnalysis).orderBy(desc(aiAnalysis.createdAt)),
    ]);

    const countBy = (items: string[]) => {
      const map: Record<string, number> = {};
      for (const item of items) {
        map[item] = (map[item] || 0) + 1;
      }
      return Object.entries(map).map(([name, value]) => ({ name, value }));
    };

    const byCategory = countBy(allEmergencies.map((e) => e.category));
    const byPriority = countBy(allEmergencies.map((e) => e.priority));
    const byStatus = countBy(allEmergencies.map((e) => e.status));
    const byClassificationMethod = countBy(
      allEmergencies.map((e) => e.classificationMethod)
    );

    const totalAffectedPeople = allEmergencies.reduce(
      (acc, e) => acc + (e.affectedPeople || 0),
      0
    );

    return res.json({
      analytics: {
        byCategory,
        byPriority,
        byStatus,
        byClassificationMethod,
        totalAffectedPeople,
        recentAiAnalyses: analyses.slice(0, 15),
        aiConfig: getAiConfigStatus(),
        databaseMode: getDbMode(),
      },
    });
  } catch (err) {
    console.error("[ADMIN ANALYTICS ERROR]", err);
    return res.status(500).json({ error: "Failed to load analytics." });
  }
});

router.post("/demo/reset", async (_req, res) => {
  try {
    const result = await seedDemoData({ resetDemoOnly: true });
    return res.json({
      message: "Demo data has been reset cleanly. Real user submissions were preserved.",
      result,
    });
  } catch (err) {
    console.error("[ADMIN DEMO RESET ERROR]", err);
    return res.status(500).json({ error: "Failed to reset demo data." });
  }
});

export default router;
