import type { Server as HttpServer } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import jwt from "jsonwebtoken";
import { and, eq } from "drizzle-orm";
import type { UserRole } from "@shared/constants";
import { getDb } from "../db";
import {
  assignments,
  emergencyRequests,
  rescueTeams,
  volunteers,
} from "@shared/schema";

interface AuthedSocket extends WebSocket {
  userId?: number;
  userRole?: UserRole;
  subscribedEmergencies: Set<number>;
  isAlive?: boolean;
}

let wss: WebSocketServer | null = null;

function parseCookies(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      result[k] = v;
    }
  }
  return result;
}

async function canSubscribeToEmergency(
  userId: number | undefined,
  userRole: UserRole | undefined,
  emergencyId: number
): Promise<boolean> {
  if (!userId || !userRole) return false;
  if (userRole === "admin") return true;

  const db = await getDb();
  const [emg] = await db
    .select({ id: emergencyRequests.id, userId: emergencyRequests.userId })
    .from(emergencyRequests)
    .where(eq(emergencyRequests.id, emergencyId));
  if (!emg) return false;

  if (userRole === "citizen") {
    return emg.userId === userId;
  }

  if (userRole === "rescue_team") {
    const [team] = await db
      .select({ id: rescueTeams.id })
      .from(rescueTeams)
      .where(eq(rescueTeams.userId, userId));
    if (!team) return false;
    const rows = await db
      .select({ id: assignments.id })
      .from(assignments)
      .where(
        and(
          eq(assignments.emergencyId, emergencyId),
          eq(assignments.teamId, team.id)
        )
      );
    return rows.length > 0;
  }

  if (userRole === "volunteer") {
    const [vol] = await db
      .select({ id: volunteers.id })
      .from(volunteers)
      .where(eq(volunteers.userId, userId));
    if (!vol) return false;
    const rows = await db
      .select({ id: assignments.id })
      .from(assignments)
      .where(
        and(
          eq(assignments.emergencyId, emergencyId),
          eq(assignments.volunteerId, vol.id)
        )
      );
    return rows.length > 0;
  }

  return false;
}

export function initWebSocketServer(server: HttpServer, jwtSecret: string) {
  wss = new WebSocketServer({ server, path: "/ws", maxPayload: 16 * 1024 });

  wss.on("connection", (ws: AuthedSocket, req) => {
    ws.isAlive = true;
    ws.subscribedEmergencies = new Set<number>();

    try {
      const cookies = parseCookies(req.headers.cookie);
      const url = new URL(req.url || "/ws", "http://localhost");
      const token =
        cookies.rg_token || url.searchParams.get("token") || undefined;

      if (token) {
        const decoded = jwt.verify(token, jwtSecret) as {
          id: number;
          role: UserRole;
        };
        ws.userId = decoded.id;
        ws.userRole = decoded.role;
      }
    } catch {
      // Unauthenticated sockets only receive sanitized public map broadcasts
    }

    ws.on("pong", () => {
      ws.isAlive = true;
    });

    ws.on("message", async (raw) => {
      try {
        const text = typeof raw === "string" ? raw : raw.toString("utf8");
        if (text.length > 4096) return;
        const msg = JSON.parse(text);
        if (!msg || typeof msg.type !== "string") return;

        if (msg.type === "ping") {
          ws.send(JSON.stringify({ type: "pong", timestamp: new Date().toISOString() }));
          return;
        }

        if (msg.type === "subscribe_emergency") {
          const emergencyId = Number(msg.emergencyId);
          if (!Number.isInteger(emergencyId) || emergencyId <= 0) {
            ws.send(
              JSON.stringify({
                type: "subscription_error",
                error: "Invalid emergencyId.",
              })
            );
            return;
          }
          const allowed = await canSubscribeToEmergency(
            ws.userId,
            ws.userRole,
            emergencyId
          );
          if (!allowed) {
            ws.send(
              JSON.stringify({
                type: "subscription_error",
                emergencyId,
                error: "Unauthorized subscription.",
              })
            );
            return;
          }
          ws.subscribedEmergencies.add(emergencyId);
          ws.send(
            JSON.stringify({
              type: "subscribed_emergency",
              emergencyId,
              timestamp: new Date().toISOString(),
            })
          );
          return;
        }

        if (msg.type === "unsubscribe_emergency") {
          const emergencyId = Number(msg.emergencyId);
          if (Number.isInteger(emergencyId)) {
            ws.subscribedEmergencies.delete(emergencyId);
          }
        }
      } catch {
        // Ignore malformed incoming WS payloads
      }
    });

    ws.send(
      JSON.stringify({
        type: "connected",
        authenticated: Boolean(ws.userId),
        role: ws.userRole || null,
        timestamp: new Date().toISOString(),
      })
    );
  });

  const interval = setInterval(() => {
    if (!wss) return;
    wss.clients.forEach((client) => {
      const sock = client as AuthedSocket;
      if (sock.isAlive === false) {
        sock.terminate();
        return;
      }
      sock.isAlive = false;
      sock.ping();
    });
  }, 30000);

  wss.on("close", () => clearInterval(interval));
  console.log("[WS] WebSocket server attached at /ws");
}

function makeEventEnvelope(eventType: string, payload: unknown) {
  return JSON.stringify({
    eventId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    type: eventType,
    payload,
    timestamp: new Date().toISOString(),
  });
}

export function broadcastEvent(
  eventType: string,
  payload: unknown,
  options?: {
    targetUserIds?: number[];
    targetRoles?: UserRole[];
    emergencyId?: number;
  }
) {
  if (!wss) return;
  const message = makeEventEnvelope(eventType, payload);

  wss.clients.forEach((client) => {
    const sock = client as AuthedSocket;
    if (sock.readyState !== WebSocket.OPEN) return;

    if (options?.emergencyId !== undefined) {
      const isAdmin = sock.userRole === "admin";
      const isSubscribed = sock.subscribedEmergencies?.has(options.emergencyId);
      const isTargetUser =
        options.targetUserIds &&
        sock.userId !== undefined &&
        options.targetUserIds.includes(sock.userId);
      if (!isAdmin && !isSubscribed && !isTargetUser) {
        return;
      }
    } else if (options?.targetUserIds && options.targetUserIds.length > 0) {
      const matchUser =
        sock.userId !== undefined &&
        options.targetUserIds.includes(sock.userId);
      const matchRole =
        options.targetRoles &&
        sock.userRole !== undefined &&
        options.targetRoles.includes(sock.userRole);
      if (!matchUser && !matchRole) return;
    } else if (options?.targetRoles && options.targetRoles.length > 0) {
      if (!sock.userRole || !options.targetRoles.includes(sock.userRole)) return;
    }

    sock.send(message);
  });
}
