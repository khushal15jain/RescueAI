import React from "react";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { RouterProvider, useRouter } from "@/lib/router";
import { Navbar } from "@/components/layout/Navbar";
import { ToastContainer } from "@/components/ui/ToastContainer";
import { LandingPage } from "@/pages/LandingPage";
import { LoginPage, RegisterPage } from "@/pages/AuthPages";
import { SosPage } from "@/pages/SosPage";
import { MapPage } from "@/pages/MapPage";
import { VisionPage } from "@/pages/VisionPage";
import { AssistantPage } from "@/pages/AssistantPage";
import { CitizenDashboard } from "@/pages/CitizenDashboard";
import { VolunteerDashboard } from "@/pages/VolunteerDashboard";
import { RescueTeamDashboard } from "@/pages/RescueTeamDashboard";
import { AdminDashboard } from "@/pages/AdminDashboard";
import { ProfilePage } from "@/pages/ProfilePage";
import type { UserRole } from "@shared/constants";
import { ShieldAlert } from "lucide-react";

function ProtectedRoute({
  allowedRoles,
  children,
}: {
  allowedRoles?: UserRole[];
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();
  const { navigate } = useRouter();

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center text-sm text-slate-500">
        Verifying session...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center space-y-4">
        <ShieldAlert className="w-10 h-10 text-amber-500 mx-auto" />
        <h2 className="text-xl font-bold text-slate-900">Sign In Required</h2>
        <p className="text-sm text-slate-600">
          Please sign in to access this dashboard.
        </p>
        <button
          onClick={() => navigate("/login")}
          className="px-5 py-2.5 rounded-xl bg-[#0B192C] text-white text-sm font-semibold cursor-pointer"
        >
          Go to Login
        </button>
      </div>
    );
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center space-y-4">
        <ShieldAlert className="w-10 h-10 text-red-600 mx-auto" />
        <h2 className="text-xl font-bold text-slate-900">Access Restricted</h2>
        <p className="text-sm text-slate-600">
          Your account role (<strong>{user.role.replace("_", " ")}</strong>) is
          not authorized for this area.
        </p>
        <button
          onClick={() => navigate("/")}
          className="px-5 py-2.5 rounded-xl bg-[#0B192C] text-white text-sm font-semibold cursor-pointer"
        >
          Return Home
        </button>
      </div>
    );
  }

  return <>{children}</>;
}

function AppRoutes() {
  const { path } = useRouter();

  let page: React.ReactNode;
  switch (path) {
    case "/":
      page = <LandingPage />;
      break;
    case "/login":
      page = <LoginPage />;
      break;
    case "/register":
      page = <RegisterPage />;
      break;
    case "/sos":
      page = <SosPage />;
      break;
    case "/map":
      page = <MapPage />;
      break;
    case "/vision":
      page = <VisionPage />;
      break;
    case "/assistant":
      page = <AssistantPage />;
      break;
    case "/dashboard":
      page = (
        <ProtectedRoute>
          <CitizenDashboard />
        </ProtectedRoute>
      );
      break;
    case "/volunteer":
      page = (
        <ProtectedRoute allowedRoles={["volunteer", "admin"]}>
          <VolunteerDashboard />
        </ProtectedRoute>
      );
      break;
    case "/rescue-team":
      page = (
        <ProtectedRoute allowedRoles={["rescue_team", "admin"]}>
          <RescueTeamDashboard />
        </ProtectedRoute>
      );
      break;
    case "/admin":
      page = (
        <ProtectedRoute allowedRoles={["admin"]}>
          <AdminDashboard />
        </ProtectedRoute>
      );
      break;
    case "/profile":
      page = (
        <ProtectedRoute>
          <ProfilePage />
        </ProtectedRoute>
      );
      break;
    default:
      page = <LandingPage />;
      break;
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar />
      <div className="flex-1">{page}</div>
      <ToastContainer />
    </div>
  );
}

export default function App() {
  return (
    <RouterProvider>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </RouterProvider>
  );
}
