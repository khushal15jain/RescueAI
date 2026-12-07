import "dotenv/config";
import http from "node:http";
import path from "node:path";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { getDb, getDbMode } from "./db";
import { seedDemoData } from "./db/seed";
import { getJwtSecret } from "./middleware/auth";
import { UPLOAD_DIR } from "./middleware/upload";
import { initWebSocketServer } from "./services/realtime";

import authRoutes from "./routes/auth";
import emergencyRoutes from "./routes/emergencies";
import aiRoutes from "./routes/ai";
import rescueRoutes from "./routes/rescue";
import adminRoutes from "./routes/admin";
import notificationRoutes from "./routes/notifications";

const API_DOCS = {
  service: "RescueGrid AI REST API",
  version: "1.0.0",
  endpoints: [
    { method: "POST", path: "/api/auth/register", auth: "Public", description: "Register citizen, volunteer, or rescue_team account" },
    { method: "POST", path: "/api/auth/login", auth: "Public", description: "Login and receive JWT session cookie + token" },
    { method: "POST", path: "/api/auth/logout", auth: "Public", description: "Clear session cookie" },
    { method: "GET", path: "/api/auth/me", auth: "Authenticated", description: "Fetch current user and role profile" },
    { method: "POST", path: "/api/emergencies", auth: "Authenticated", description: "Submit SOS request with GPS & optional image; runs AI classification" },
    { method: "GET", path: "/api/emergencies", auth: "Public/Filtered", description: "List emergency requests with category, priority, status, and search filters" },
    { method: "GET", path: "/api/emergencies/:id", auth: "Public", description: "Get emergency detail, AI analysis, and smart rescue/shelter recommendations" },
    { method: "PATCH", path: "/api/emergencies/:id/status", auth: "Admin / Assigned Team", description: "Update emergency request status" },
    { method: "PATCH", path: "/api/emergencies/:id/classification", auth: "Admin", description: "Review and override AI classification" },
    { method: "POST", path: "/api/ai/classify", auth: "Public/Rate-limited", description: "Classify emergency description text via LLM or rule-based fallback" },
    { method: "POST", path: "/api/ai/analyze-image", auth: "Authenticated", description: "Analyze disaster image for floodwater, road waterlogging, debris, structural damage" },
    { method: "POST", path: "/api/ai/chat", auth: "Public/Rate-limited", description: "Multilingual (English & Telugu) AI emergency assistant" },
    { method: "GET", path: "/api/rescue-teams", auth: "Public", description: "List rescue teams (optionally ranked by suitability for ?emergencyId=)" },
    { method: "POST", path: "/api/assignments", auth: "Admin", description: "Human-approved assignment of rescue team or volunteer to emergency" },
    { method: "GET", path: "/api/assignments", auth: "Authenticated", description: "List role-scoped rescue assignments" },
    { method: "GET", path: "/api/shelters", auth: "Public", description: "List emergency shelters (sorted by distance when ?lat=&lng= provided)" },
    { method: "GET", path: "/api/map/data", auth: "Public", description: "Consolidated geospatial payload for Live Rescue Map" },
    { method: "GET", path: "/api/admin/statistics", auth: "Admin", description: "Real-time database statistics for Admin Dashboard" },
    { method: "GET", path: "/api/admin/analytics", auth: "Admin", description: "Category, priority, status, and AI method analytics" },
    { method: "POST", path: "/api/admin/demo/reset", auth: "Admin", description: "Reset demo records without affecting real user submissions" },
  ],
};

async function startServer() {
  const app = express();
  const server = http.createServer(app);

  // Initialize DB & seed demo dataset if fresh
  await getDb();
  await seedDemoData({ resetDemoOnly: false });

  // Middleware
  const allowedOrigin = process.env.CORS_ORIGIN?.trim();
  app.use(
    cors({
      origin: allowedOrigin ? allowedOrigin.split(",").map((s) => s.trim()) : true,
      credentials: true,
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: true }));

  // Uploaded disaster photos
  app.use("/uploads", express.static(UPLOAD_DIR));

  // Health & API Docs
  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "RescueGrid AI",
      databaseMode: getDbMode(),
      timestamp: new Date().toISOString(),
    });
  });
  app.get("/api/docs", (_req, res) => {
    res.json(API_DOCS);
  });

  // API Routes
  app.use("/api/auth", authRoutes);
  app.use("/api/emergencies", emergencyRoutes);
  app.use("/api/ai", aiRoutes);
  app.use("/api", rescueRoutes);
  app.use("/api/admin", adminRoutes);
  app.use("/api/notifications", notificationRoutes);

  // Unknown /api route handler
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });

  // WebSocket Server
  initWebSocketServer(server, getJwtSecret());

  // Frontend Vite Dev Middleware or Production Static Files
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: { server } },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const publicDir = path.resolve(import.meta.dirname, "public");
    app.use(express.static(publicDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(publicDir, "index.html"));
    });
  }

  // Global Error Handler
  app.use(
    (
      err: Error,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      console.error("[SERVER ERROR]", err.message);
      res.status(500).json({ error: "Internal server error." });
    }
  );

  const port = Number(process.env.PORT) || 5000;
  server.listen(port, "0.0.0.0", () => {
    console.log(
      `[RescueGrid AI] Server listening on http://localhost:${port} (${process.env.NODE_ENV || "development"})`
    );
  });
}

startServer().catch((err) => {
  console.error("[FATAL STARTUP ERROR]", err);
  process.exit(1);
});
