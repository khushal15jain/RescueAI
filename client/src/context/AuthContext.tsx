import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
} from "react";
import {
  apiFetch,
  type User,
  type VolunteerProfile,
  type RescueTeam,
  type NotificationItem,
} from "@/lib/api";
import { WS_EVENTS } from "@shared/constants";

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant?: "info" | "success" | "warning" | "error";
}

export interface WsEventEnvelope {
  eventId?: string;
  type: string;
  payload: any;
  timestamp: string;
}

interface AuthContextValue {
  user: User | null;
  volunteerProfile: VolunteerProfile | null;
  rescueTeamProfile: RescueTeam | null;
  loading: boolean;
  notifications: NotificationItem[];
  unreadCount: number;
  wsConnected: boolean;
  lastRealtimeTick: number;
  lastWsEvent: WsEventEnvelope | null;
  toasts: ToastMessage[];
  addToast: (toast: Omit<ToastMessage, "id">) => void;
  removeToast: (id: string) => void;
  subscribeEmergency: (emergencyId: number) => void;
  unsubscribeEmergency: (emergencyId: number) => void;
  refreshAuth: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  markAllRead: () => Promise<void>;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: Record<string, unknown>) => Promise<User>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const TRACKED_WS_EVENTS = new Set<string>([
  "emergency:created",
  "emergency:updated",
  "assignment:created",
  "team:updated",
  WS_EVENTS.RESCUE_PROGRESS_UPDATED,
  WS_EVENTS.TEAM_STATUS_UPDATED,
  WS_EVENTS.EMERGENCY_STATUS_UPDATED,
  WS_EVENTS.TEAM_LOCATION_UPDATED,
  WS_EVENTS.TEAM_ASSIGNED,
  WS_EVENTS.RESCUE_COMPLETED,
  WS_EVENTS.INCIDENT_CLOSED,
]);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [volunteerProfile, setVolunteerProfile] =
    useState<VolunteerProfile | null>(null);
  const [rescueTeamProfile, setRescueTeamProfile] =
    useState<RescueTeam | null>(null);
  const [loading, setLoading] = useState(true);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [wsConnected, setWsConnected] = useState(false);
  const [lastRealtimeTick, setLastRealtimeTick] = useState(Date.now());
  const [lastWsEvent, setLastWsEvent] = useState<WsEventEnvelope | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const userRef = useRef<User | null>(null);
  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const pendingSubsRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (toast: Omit<ToastMessage, "id">) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-4), { ...toast, id }]);
      setTimeout(() => {
        removeToast(id);
      }, 5000);
    },
    [removeToast]
  );

  const refreshNotifications = useCallback(async () => {
    if (!userRef.current) return;
    try {
      const data = await apiFetch<{
        notifications: NotificationItem[];
        unreadCount: number;
      }>("/api/notifications");
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
    } catch {
      // Not authenticated or transient failure
    }
  }, []);

  const refreshAuth = useCallback(async () => {
    try {
      const data = await apiFetch<{
        user: User;
        volunteerProfile: VolunteerProfile | null;
        rescueTeamProfile: RescueTeam | null;
      }>("/api/auth/me");
      userRef.current = data.user;
      setUser(data.user);
      setVolunteerProfile(data.volunteerProfile);
      setRescueTeamProfile(data.rescueTeamProfile);
      await refreshNotifications();
    } catch {
      userRef.current = null;
      setUser(null);
      setVolunteerProfile(null);
      setRescueTeamProfile(null);
      setNotifications([]);
      setUnreadCount(0);
    } finally {
      setLoading(false);
    }
  }, [refreshNotifications]);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  const subscribeEmergency = useCallback((emergencyId: number) => {
    pendingSubsRef.current.add(emergencyId);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({ type: "subscribe_emergency", emergencyId })
      );
    }
  }, []);

  const unsubscribeEmergency = useCallback((emergencyId: number) => {
    pendingSubsRef.current.delete(emergencyId);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({ type: "unsubscribe_emergency", emergencyId })
      );
    }
  }, []);

  // Persistent WebSocket real-time connection + reconnect fresh DB sync + 15s polling fallback
  useEffect(() => {
    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    function connect() {
      if (closed) return;
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        // Resubscribe to any active emergency rooms
        for (const emgId of pendingSubsRef.current) {
          ws.send(
            JSON.stringify({ type: "subscribe_emergency", emergencyId: emgId })
          );
        }
        // Fetch fresh DB state after (re)connecting
        setLastRealtimeTick(Date.now());
        if (userRef.current) {
          refreshNotifications();
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as WsEventEnvelope;

          // Deduplicate event processing by eventId
          if (msg.eventId) {
            if (seenEventIdsRef.current.has(msg.eventId)) return;
            seenEventIdsRef.current.add(msg.eventId);
            if (seenEventIdsRef.current.size > 200) {
              const first = seenEventIdsRef.current.values().next().value;
              if (first) seenEventIdsRef.current.delete(first);
            }
          }

          if (TRACKED_WS_EVENTS.has(msg.type)) {
            setLastWsEvent(msg);
            setLastRealtimeTick(Date.now());
            if (userRef.current) {
              refreshNotifications();
            }
            if (
              msg.type === "emergency:created" &&
              userRef.current?.role === "admin"
            ) {
              const emg = msg.payload?.emergency;
              addToast({
                title: `New ${emg?.priority || ""} SOS Alert`,
                description: `${emg?.emergencyCode || ""} — ${emg?.category || ""} at ${emg?.address || ""}`,
                variant: emg?.priority === "Critical" ? "error" : "warning",
              });
            }
          }
        } catch {
          // Ignore malformed WS frame
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closed) {
          reconnectTimer = setTimeout(connect, 4000);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    connect();

    const pollInterval = setInterval(() => {
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        setLastRealtimeTick(Date.now());
        if (userRef.current) refreshNotifications();
      }
    }, 15000);

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      clearInterval(pollInterval);
      wsRef.current?.close();
    };
  }, [refreshNotifications, addToast]);

  const login = async (email: string, password: string) => {
    const data = await apiFetch<{ user: User }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    await refreshAuth();
    // Reconnect WS so socket picks up new auth cookie
    wsRef.current?.close();
    return data.user;
  };

  const register = async (payload: Record<string, unknown>) => {
    const data = await apiFetch<{ user: User }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await refreshAuth();
    wsRef.current?.close();
    return data.user;
  };

  const logout = async () => {
    await apiFetch("/api/auth/logout", { method: "POST" });
    userRef.current = null;
    setUser(null);
    setVolunteerProfile(null);
    setRescueTeamProfile(null);
    setNotifications([]);
    setUnreadCount(0);
    wsRef.current?.close();
  };

  const markAllRead = async () => {
    await apiFetch("/api/notifications/read-all", { method: "POST" });
    await refreshNotifications();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        volunteerProfile,
        rescueTeamProfile,
        loading,
        notifications,
        unreadCount,
        wsConnected,
        lastRealtimeTick,
        lastWsEvent,
        toasts,
        addToast,
        removeToast,
        subscribeEmergency,
        unsubscribeEmergency,
        refreshAuth,
        refreshNotifications,
        markAllRead,
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
