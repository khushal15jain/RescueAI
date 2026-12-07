import type { Server as HttpServer } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import jwt from "jsonwebtoken";
import type { UserRole } from "@shared/constants";

interface AuthedSocket extends WebSocket {
  userId?: number;
  userRole?: UserRole;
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

export function initWebSocketServer(server: HttpServer, jwtSecret: string) {
  wss = new WebSocketServer({ server, path: "/ws" });

  wss.on("connection", (ws: AuthedSocket, req) => {
    ws.isAlive = true;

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
      // Unauthenticated sockets can still subscribe to public map refresh broadcasts
    }

    ws.on("pong", () => {
      ws.isAlive = true;
    });

    ws.send(
      JSON.stringify({
        type: "connected",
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

export function broadcastEvent(
  eventType: string,
  payload: unknown,
  options?: { targetUserIds?: number[]; targetRoles?: UserRole[] }
) {
  if (!wss) return;
  const message = JSON.stringify({
    type: eventType,
    payload,
    timestamp: new Date().toISOString(),
  });

  wss.clients.forEach((client) => {
    const sock = client as AuthedSocket;
    if (sock.readyState !== WebSocket.OPEN) return;

    if (options?.targetUserIds && options.targetUserIds.length > 0) {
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
