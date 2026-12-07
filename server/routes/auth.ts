import { Router } from "express";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { z } from "zod";
import rateLimit from "express-rate-limit";
import { getDb } from "../db";
import { users, volunteers, rescueTeams } from "@shared/schema";
import {
  requireAuth,
  signAuthToken,
  setAuthCookie,
  clearAuthCookie,
} from "../middleware/auth";
import type { UserRole } from "@shared/constants";

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 50,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many authentication requests. Please wait a moment." },
});

const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
  email: z.string().trim().email("Valid email address is required"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128),
  phone: z.string().trim().min(5, "Phone number is required").max(30),
  role: z.enum(["citizen", "volunteer", "rescue_team"]).default("citizen"),
  skills: z.string().trim().max(300).optional(),
  location: z.string().trim().max(200).optional(),
  teamName: z.string().trim().max(120).optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

router.post("/register", authLimiter, async (req, res) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || "Invalid registration input.",
      });
    }

    const { name, email, password, phone, role, skills, location, teamName } =
      parsed.data;
    const normalizedEmail = email.toLowerCase();
    const db = await getDb();

    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail));

    if (existing.length > 0) {
      return res
        .status(409)
        .json({ error: "An account with this email already exists." });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const [created] = await db
      .insert(users)
      .values({
        name,
        email: normalizedEmail,
        passwordHash,
        role,
        phone,
        isDemo: false,
      })
      .returning();

    if (role === "volunteer") {
      await db.insert(volunteers).values({
        userId: created.id,
        skills: skills || "First Aid, Community Support",
        availability: "available",
        location: location || "Not specified",
        locationConsent: false,
        isDemo: false,
      });
    } else if (role === "rescue_team") {
      await db.insert(rescueTeams).values({
        userId: created.id,
        teamName: teamName || `${name} Response Unit`,
        leaderName: name,
        contact: phone,
        latitude: 16.5062,
        longitude: 80.648,
        capacity: 10,
        skills: skills || "General Search & Rescue, Medical Support",
        availability: "available",
        isDemo: false,
      });
    }

    const payload = {
      id: created.id,
      email: created.email,
      name: created.name,
      role: created.role as UserRole,
    };

    const token = signAuthToken(payload);
    setAuthCookie(res, token);

    return res.status(201).json({
      user: {
        id: created.id,
        name: created.name,
        email: created.email,
        role: created.role,
        phone: created.phone,
        isDemo: created.isDemo,
        createdAt: created.createdAt,
      },
      token,
    });
  } catch (err) {
    console.error("[AUTH REGISTER ERROR]", err);
    return res.status(500).json({ error: "Registration failed." });
  }
});

router.post("/login", authLimiter, async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Email and password are required." });
    }

    const db = await getDb();
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, parsed.data.email.toLowerCase()));

    if (!user) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const payload = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role as UserRole,
    };
    const token = signAuthToken(payload);
    setAuthCookie(res, token);

    return res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        phone: user.phone,
        isDemo: user.isDemo,
        createdAt: user.createdAt,
      },
      token,
    });
  } catch (err) {
    console.error("[AUTH LOGIN ERROR]", err);
    return res.status(500).json({ error: "Login failed." });
  }
});

router.post("/logout", (_req, res) => {
  clearAuthCookie(res);
  return res.json({ message: "Logged out successfully." });
});

router.get("/me", requireAuth, async (req, res) => {
  try {
    const db = await getDb();
    const [user] = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        phone: users.phone,
        isDemo: users.isDemo,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, req.user!.id));

    if (!user) {
      clearAuthCookie(res);
      return res.status(401).json({ error: "User not found." });
    }

    let volunteerProfile = null;
    let rescueTeamProfile = null;

    if (user.role === "volunteer") {
      const [vp] = await db
        .select()
        .from(volunteers)
        .where(eq(volunteers.userId, user.id));
      volunteerProfile = vp || null;
    } else if (user.role === "rescue_team") {
      const [tp] = await db
        .select()
        .from(rescueTeams)
        .where(eq(rescueTeams.userId, user.id));
      rescueTeamProfile = tp || null;
    }

    return res.json({ user, volunteerProfile, rescueTeamProfile });
  } catch (err) {
    console.error("[AUTH ME ERROR]", err);
    return res.status(500).json({ error: "Failed to load profile." });
  }
});

router.patch("/profile", requireAuth, async (req, res) => {
  try {
    const schema = z.object({
      name: z.string().trim().min(2).max(100).optional(),
      phone: z.string().trim().min(5).max(30).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid profile fields." });
    }

    const db = await getDb();
    const updates: Partial<typeof users.$inferInsert> = {};
    if (parsed.data.name) updates.name = parsed.data.name;
    if (parsed.data.phone) updates.phone = parsed.data.phone;

    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, req.user!.id))
      .returning();

    if (!updated) {
      return res.status(404).json({ error: "User not found." });
    }

    const { passwordHash: _ignored, ...safeUser } = updated;
    return res.json({ user: safeUser });
  } catch (err) {
    console.error("[AUTH PROFILE UPDATE ERROR]", err);
    return res.status(500).json({ error: "Failed to update profile." });
  }
});

export default router;
