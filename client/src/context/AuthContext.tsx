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

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant?: "info" | "success" | "warning" | "error";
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
  toasts: ToastMessage[];
  addToast: (toast: Omit<ToastMessage, "id">) => void;
  removeToast: (id: string) => void;
  refreshAuth: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  markAllRead: () => Promise<void>;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: Record<string, unknown>) => Promise<User>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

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
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const wsRef = useRef<WebSocket | null>(null);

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
      setUser(data.user);
      setVolunteerProfile(data.volunteerProfile);
      setRescueTeamProfile(data.rescueTeamProfile);
      await refreshNotifications();
    } catch {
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

  // WebSocket real-time updates + 15s polling fallback when disconnected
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
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (
            msg.type === "emergency:created" ||
            msg.type === "emergency:updated" ||
            msg.type === "assignment:created" ||
            msg.type === "team:updated"
          ) {
            setLastRealtimeTick(Date.now());
            if (user) {
              refreshNotifications();
            }
            if (msg.type === "emergency:created" && user?.role === "admin") {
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
          reconnectTimer = setTimeout(connect, 5000);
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
        if (user) refreshNotifications();
      }
    }, 15000);

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      clearInterval(pollInterval);
      wsRef.current?.close();
    };
  }, [user, refreshNotifications, addToast]);

  const login = async (email: string, password: string) => {
    const data = await apiFetch<{ user: User }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    await refreshAuth();
    return data.user;
  };

  const register = async (payload: Record<string, unknown>) => {
    const data = await apiFetch<{ user: User }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await refreshAuth();
    return data.user;
  };

  const logout = async () => {
    await apiFetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setVolunteerProfile(null);
    setRescueTeamProfile(null);
    setNotifications([]);
    setUnreadCount(0);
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
        toasts,
        addToast,
        removeToast,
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
