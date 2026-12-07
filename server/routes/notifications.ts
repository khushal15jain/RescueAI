import { Router } from "express";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "../db";
import { notifications } from "@shared/schema";
import { requireAuth } from "../middleware/auth";

const router = Router();

router.use(requireAuth);

router.get("/", async (req, res) => {
  try {
    const db = await getDb();
    const list = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.user!.id))
      .orderBy(desc(notifications.createdAt));

    return res.json({
      notifications: list.slice(0, 30),
      unreadCount: list.filter((n) => !n.isRead).length,
    });
  } catch (err) {
    console.error("[NOTIFICATIONS GET ERROR]", err);
    return res.status(500).json({ error: "Failed to load notifications." });
  }
});

router.patch("/:id/read", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ error: "Invalid notification ID." });
    }
    const db = await getDb();
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(
        and(eq(notifications.id, id), eq(notifications.userId, req.user!.id))
      );
    return res.json({ ok: true });
  } catch (err) {
    console.error("[NOTIFICATION READ ERROR]", err);
    return res.status(500).json({ error: "Failed to mark notification read." });
  }
});

router.post("/read-all", async (req, res) => {
  try {
    const db = await getDb();
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, req.user!.id));
    return res.json({ ok: true });
  } catch (err) {
    console.error("[NOTIFICATION READ ALL ERROR]", err);
    return res.status(500).json({ error: "Failed to mark notifications read." });
  }
});

export default router;
