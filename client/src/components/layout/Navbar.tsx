import { useState } from "react";
import {
  ShieldAlert,
  Bell,
  Menu,
  X,
  MapPin,
  Bot,
  Camera,
  LayoutDashboard,
  LogOut,
  User as UserIcon,
  Radio,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useRouter } from "@/lib/router";

export function getDashboardPathForRole(role?: string) {
  switch (role) {
    case "admin":
      return "/admin";
    case "rescue_team":
      return "/rescue-team";
    case "volunteer":
      return "/volunteer";
    default:
      return "/dashboard";
  }
}

export function Navbar() {
  const {
    user,
    notifications,
    unreadCount,
    wsConnected,
    markAllRead,
    logout,
  } = useAuth();
  const { path, navigate } = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    setMobileOpen(false);
    navigate("/");
  };

  const navLinkClass = (target: string) =>
    `px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
      path === target
        ? "bg-white/15 text-cyan-300"
        : "text-slate-200 hover:text-white hover:bg-white/10"
    }`;

  return (
    <header className="sticky top-0 z-50 bg-[#0B192C] text-white border-b border-slate-800 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="h-16 flex items-center justify-between gap-4">
          {/* Logo */}
          <button
            onClick={() => navigate("/")}
            className="flex items-center gap-2.5 text-left group shrink-0"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center shadow-md shadow-cyan-500/20">
              <ShieldAlert className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-bold tracking-tight text-base text-white">
                  RescueGrid <span className="text-cyan-400">AI</span>
                </span>
              </div>
              <p className="text-[10px] text-slate-400 hidden sm:block leading-none">
                Disaster Response Network
              </p>
            </div>
          </button>

          {/* Desktop Navigation */}
          <nav className="hidden lg:flex items-center gap-1">
            <button onClick={() => navigate("/map")} className={navLinkClass("/map")}>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-cyan-400" />
                Live Rescue Map
              </span>
            </button>
            <button onClick={() => navigate("/vision")} className={navLinkClass("/vision")}>
              <span className="inline-flex items-center gap-1.5">
                <Camera className="w-4 h-4 text-cyan-400" />
                Damage Vision AI
              </span>
            </button>
            <button onClick={() => navigate("/assistant")} className={navLinkClass("/assistant")}>
              <span className="inline-flex items-center gap-1.5">
                <Bot className="w-4 h-4 text-cyan-400" />
                AI Assistant (EN/తెలుగు)
              </span>
            </button>
            {user && (
              <button
                onClick={() => navigate(getDashboardPathForRole(user.role))}
                className={navLinkClass(getDashboardPathForRole(user.role))}
              >
                <span className="inline-flex items-center gap-1.5">
                  <LayoutDashboard className="w-4 h-4 text-cyan-400" />
                  Dashboard
                </span>
              </button>
            )}
          </nav>

          {/* Right Actions */}
          <div className="flex items-center gap-2.5">
            <span
              title={
                wsConnected
                  ? "Real-time WebSocket active"
                  : "Polling fallback active"
              }
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-800/80 border border-slate-700 text-[11px] text-slate-300"
            >
              <Radio
                className={`w-3 h-3 ${
                  wsConnected ? "text-emerald-400 animate-pulse" : "text-amber-400"
                }`}
              />
              {wsConnected ? "Live" : "Sync"}
            </span>

            <button
              onClick={() => navigate("/sos")}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs sm:text-sm font-bold shadow-sm transition-colors cursor-pointer"
            >
              <ShieldAlert className="w-4 h-4" />
              <span>Emergency SOS</span>
            </button>

            {user ? (
              <>
                {/* Notifications */}
                <div className="relative">
                  <button
                    onClick={() => setNotifOpen(!notifOpen)}
                    className="relative p-2 rounded-lg hover:bg-white/10 text-slate-200 transition-colors"
                    aria-label="Notifications"
                  >
                    <Bell className="w-5 h-5" />
                    {unreadCount > 0 && (
                      <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-[10px] font-bold flex items-center justify-center text-white">
                        {unreadCount > 9 ? "9+" : unreadCount}
                      </span>
                    )}
                  </button>

                  {notifOpen && (
                    <div className="absolute right-0 mt-2 w-80 bg-white text-slate-900 rounded-xl shadow-xl border border-slate-200 overflow-hidden z-50">
                      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                          Notifications ({unreadCount} unread)
                        </span>
                        {unreadCount > 0 && (
                          <button
                            onClick={markAllRead}
                            className="text-xs font-semibold text-blue-600 hover:underline"
                          >
                            Mark all read
                          </button>
                        )}
                      </div>
                      <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                        {notifications.length === 0 ? (
                          <p className="p-4 text-xs text-slate-500 text-center">
                            No notifications yet.
                          </p>
                        ) : (
                          notifications.map((n) => (
                            <div
                              key={n.id}
                              className={`p-3 text-xs ${
                                n.isRead ? "bg-white text-slate-600" : "bg-cyan-50/60 text-slate-900 font-medium"
                              }`}
                            >
                              <p>{n.message}</p>
                              <p className="text-[10px] text-slate-400 mt-1">
                                {new Date(n.createdAt).toLocaleString()}
                              </p>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* User Menu */}
                <div className="hidden md:flex items-center gap-2 pl-2 border-l border-slate-700">
                  <button
                    onClick={() => navigate("/profile")}
                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-white/10 text-left transition-colors"
                  >
                    <div className="w-7 h-7 rounded-full bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center text-cyan-300">
                      <UserIcon className="w-3.5 h-3.5" />
                    </div>
                    <div className="leading-tight">
                      <p className="text-xs font-semibold text-white max-w-[110px] truncate">
                        {user.name}
                      </p>
                      <p className="text-[10px] uppercase tracking-wide text-cyan-300">
                        {user.role.replace("_", " ")}
                      </p>
                    </div>
                  </button>
                  <button
                    onClick={handleLogout}
                    title="Sign Out"
                    className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                </div>
              </>
            ) : (
              <div className="hidden md:flex items-center gap-2">
                <button
                  onClick={() => navigate("/login")}
                  className="px-3 py-1.5 rounded-lg text-sm font-medium text-slate-200 hover:text-white hover:bg-white/10"
                >
                  Login
                </button>
                <button
                  onClick={() => navigate("/register")}
                  className="px-3.5 py-1.5 rounded-lg text-sm font-semibold bg-cyan-500 hover:bg-cyan-400 text-[#0B192C] transition-colors"
                >
                  Register
                </button>
              </div>
            )}

            {/* Mobile Toggle */}
            <button
              onClick={() => setMobileOpen(!mobileOpen)}
              className="lg:hidden p-2 rounded-lg hover:bg-white/10 text-slate-200"
              aria-label="Toggle Menu"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Menu */}
      {mobileOpen && (
        <div className="lg:hidden bg-[#0F2442] border-t border-slate-800 px-4 py-3 space-y-1.5">
          <button
            onClick={() => {
              navigate("/map");
              setMobileOpen(false);
            }}
            className="w-full text-left px-3 py-2 rounded-lg text-sm font-medium text-slate-100 hover:bg-white/10 flex items-center gap-2"
          >
            <MapPin className="w-4 h-4 text-cyan-400" /> Live Rescue Map
          </button>
          <button
            onClick={() => {
              navigate("/vision");
              setMobileOpen(false);
            }}
            className="w-full text-left px-3 py-2 rounded-lg text-sm font-medium text-slate-100 hover:bg-white/10 flex items-center gap-2"
          >
            <Camera className="w-4 h-4 text-cyan-400" /> Damage Vision AI
          </button>
          <button
            onClick={() => {
              navigate("/assistant");
              setMobileOpen(false);
            }}
            className="w-full text-left px-3 py-2 rounded-lg text-sm font-medium text-slate-100 hover:bg-white/10 flex items-center gap-2"
          >
            <Bot className="w-4 h-4 text-cyan-400" /> AI Assistant (EN / తెలుగు)
          </button>

          {user ? (
            <>
              <button
                onClick={() => {
                  navigate(getDashboardPathForRole(user.role));
                  setMobileOpen(false);
                }}
                className="w-full text-left px-3 py-2 rounded-lg text-sm font-medium text-cyan-300 hover:bg-white/10 flex items-center gap-2"
              >
                <LayoutDashboard className="w-4 h-4" /> My Dashboard ({user.role.replace("_", " ")})
              </button>
              <button
                onClick={() => {
                  navigate("/profile");
                  setMobileOpen(false);
                }}
                className="w-full text-left px-3 py-2 rounded-lg text-sm font-medium text-slate-200 hover:bg-white/10 flex items-center gap-2"
              >
                <UserIcon className="w-4 h-4" /> Profile ({user.name})
              </button>
              <button
                onClick={handleLogout}
                className="w-full text-left px-3 py-2 rounded-lg text-sm font-medium text-red-300 hover:bg-white/10 flex items-center gap-2"
              >
                <LogOut className="w-4 h-4" /> Sign Out
              </button>
            </>
          ) : (
            <div className="pt-2 flex gap-2">
              <button
                onClick={() => {
                  navigate("/login");
                  setMobileOpen(false);
                }}
                className="flex-1 py-2 rounded-lg border border-slate-600 text-sm font-medium text-center"
              >
                Login
              </button>
              <button
                onClick={() => {
                  navigate("/register");
                  setMobileOpen(false);
                }}
                className="flex-1 py-2 rounded-lg bg-cyan-500 text-[#0B192C] text-sm font-semibold text-center"
              >
                Register
              </button>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
