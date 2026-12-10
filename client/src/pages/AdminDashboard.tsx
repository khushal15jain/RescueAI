import React, { useEffect, useState, useCallback } from "react";
import {
  LayoutDashboard,
  ShieldAlert,
  MapPin,
  Shield,
  Users,
  Home,
  GitBranch,
  Brain,
  FileText,
  Settings,
  Search,
  Download,
  RotateCcw,
  CheckCircle2,
  Plus,
  X,
  Printer,
  HeartPulse,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  CartesianGrid,
} from "recharts";
import {
  apiFetch,
  type EmergencyRequest,
  type RescueTeam,
  type VolunteerProfile,
  type Shelter,
  type ResourceItem,
  type RescueUpdateRecord,
  type StatusHistoryRecord,
  type MedicalOperationRecord,
} from "@/lib/api";
import {
  EMERGENCY_CATEGORIES,
  EMERGENCY_STATUSES,
  MEDICAL_OPERATION_STATUSES,
  MEDICAL_URGENCIES,
  PRIORITY_LEVELS,
} from "@shared/constants";
import { useAuth } from "@/context/AuthContext";
import {
  PriorityBadge,
  StatusBadge,
  DemoBadge,
  ClassificationMethodBadge,
} from "@/components/ui/Badges";
import { LiveRescueMap } from "@/components/map/LiveRescueMap";

type AdminTab =
  | "overview"
  | "emergencies"
  | "map"
  | "teams"
  | "volunteers"
  | "shelters"
  | "allocation"
  | "analytics"
  | "reports"
  | "settings";

const PRIORITY_COLORS: Record<string, string> = {
  Critical: "#DC2626",
  High: "#EA580C",
  Medium: "#CA8A04",
  Low: "#16A34A",
};

export function AdminDashboard() {
  const { user, lastRealtimeTick, addToast } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTab>("overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [stats, setStats] = useState<any>(null);
  const [analytics, setAnalytics] = useState<any>(null);
  const [emergencies, setEmergencies] = useState<EmergencyRequest[]>([]);
  const [teams, setTeams] = useState<RescueTeam[]>([]);
  const [volunteers, setVolunteers] = useState<VolunteerProfile[]>([]);
  const [shelters, setShelters] = useState<Shelter[]>([]);
  const [resources, setResources] = useState<ResourceItem[]>([]);
  const [apiDocs, setApiDocs] = useState<any>(null);

  // Emergency filters, pagination & selected detail modal
  const [searchQuery, setSearchQuery] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [selectedEmergency, setSelectedEmergency] =
    useState<EmergencyRequest | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<{
    rescueUpdates: RescueUpdateRecord[];
    statusHistory: StatusHistoryRecord[];
    medicalOperation: MedicalOperationRecord | null;
  } | null>(null);

  const [overrideCat, setOverrideCat] = useState("Flood");
  const [overridePriority, setOverridePriority] = useState("Critical");
  const [overrideReason, setOverrideReason] = useState("");
  const [statusOverrideVal, setStatusOverrideVal] = useState("UNDER_REVIEW");
  const [statusOverrideReason, setStatusOverrideReason] = useState("");
  const [reconcileCount, setReconcileCount] = useState("");
  const [reconcileReason, setReconcileReason] = useState("");

  // Medical modal fields
  const [medHospital, setMedHospital] = useState("");
  const [medHospitalAddr, setMedHospitalAddr] = useState("");
  const [medUrgency, setMedUrgency] = useState("HIGH");
  const [medStatus, setMedStatus] = useState("TRIAGE_NEEDED");
  const [medAmbulance, setMedAmbulance] = useState(true);

  // Smart Resource Allocation state
  const [allocEmergencyId, setAllocEmergencyId] = useState<number | null>(null);
  const [allocDetail, setAllocDetail] = useState<{
    emergency: EmergencyRequest;
    recommendedTeams: RescueTeam[];
    nearbyShelters: Shelter[];
    assignments: any[];
  } | null>(null);
  const [selectedVolunteerId, setSelectedVolunteerId] = useState<string>("");
  const [allocNotes, setAllocNotes] = useState("");
  const [allowConcurrent, setAllowConcurrent] = useState(false);

  // Add Team / Shelter forms
  const [newTeam, setNewTeam] = useState({
    teamName: "",
    leaderName: "",
    contact: "",
    latitude: "16.5062",
    longitude: "80.6480",
    capacity: "12",
    skills: "Flood, Medical",
  });
  const [newShelter, setNewShelter] = useState({
    shelterName: "",
    address: "",
    latitude: "16.5062",
    longitude: "80.6480",
    capacity: "200",
    availableCapacity: "200",
  });

  const loadAll = useCallback(async () => {
    try {
      const [
        statsRes,
        analyticsRes,
        emgRes,
        teamRes,
        volRes,
        shelterRes,
        resRes,
        docsRes,
      ] = await Promise.all([
        apiFetch<{ statistics: any }>("/api/admin/statistics"),
        apiFetch<{ analytics: any }>("/api/admin/analytics"),
        apiFetch<{ emergencies: EmergencyRequest[] }>(
          "/api/emergencies?limit=100"
        ),
        apiFetch<{ rescueTeams: RescueTeam[] }>("/api/rescue-teams"),
        apiFetch<{ volunteers: VolunteerProfile[] }>("/api/volunteers"),
        apiFetch<{ shelters: Shelter[] }>("/api/shelters"),
        apiFetch<{ resources: ResourceItem[] }>("/api/resources"),
        apiFetch("/api/docs"),
      ]);

      setStats(statsRes.statistics);
      setAnalytics(analyticsRes.analytics);
      setEmergencies(emgRes.emergencies);
      setTeams(teamRes.rescueTeams);
      setVolunteers(volRes.volunteers);
      setShelters(shelterRes.shelters);
      setResources(resRes.resources);
      setApiDocs(docsRes);

      if (!allocEmergencyId && emgRes.emergencies.length > 0) {
        const firstOpen =
          emgRes.emergencies.find(
            (e) =>
              e.status !== "RESCUE_COMPLETED" &&
              e.status !== "INCIDENT_CLOSED"
          ) || emgRes.emergencies[0];
        setAllocEmergencyId(firstOpen.id);
      }
    } catch (err) {
      console.error("Admin load error:", err);
    }
  }, [allocEmergencyId]);

  useEffect(() => {
    if (user?.role === "admin") {
      loadAll();
    }
  }, [user, loadAll, lastRealtimeTick]);

  useEffect(() => {
    if (!allocEmergencyId) return;
    apiFetch<{
      emergency: EmergencyRequest;
      recommendedTeams: RescueTeam[];
      nearbyShelters: Shelter[];
      assignments: any[];
    }>(`/api/emergencies/${allocEmergencyId}`)
      .then((res) => setAllocDetail(res))
      .catch(() => {});
  }, [allocEmergencyId, lastRealtimeTick]);

  const openEmergencyModal = async (e: EmergencyRequest) => {
    setSelectedEmergency(e);
    setOverrideCat(e.category);
    setOverridePriority(e.priority);
    setOverrideReason("");
    setStatusOverrideVal(e.status);
    setStatusOverrideReason("");
    setReconcileCount(String(e.affectedPeople));
    setReconcileReason("");
    try {
      const detail = await apiFetch<any>(`/api/emergencies/${e.id}`);
      setSelectedDetail({
        rescueUpdates: detail.rescueUpdates || [],
        statusHistory: detail.statusHistory || [],
        medicalOperation: detail.medicalOperation || null,
      });
      if (detail.medicalOperation) {
        setMedHospital(detail.medicalOperation.hospitalName || "");
        setMedHospitalAddr(detail.medicalOperation.hospitalAddress || "");
        setMedUrgency(detail.medicalOperation.medicalUrgency || "HIGH");
        setMedStatus(detail.medicalOperation.medicalStatus || "TRIAGE_NEEDED");
        setMedAmbulance(Boolean(detail.medicalOperation.ambulanceRequired));
      } else {
        setMedHospital("");
        setMedHospitalAddr("");
        setMedUrgency("MODERATE");
        setMedStatus("TRIAGE_NEEDED");
        setMedAmbulance(e.injuredCount > 0);
      }
    } catch {
      setSelectedDetail(null);
    }
  };

  if (!user || user.role !== "admin") {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-3">
        <ShieldAlert className="w-10 h-10 text-red-600 mx-auto" />
        <h1 className="text-xl font-bold text-slate-900">
          Administrator Access Required
        </h1>
        <p className="text-sm text-slate-600">
          This command console is restricted to authorized emergency
          administrators.
        </p>
      </div>
    );
  }

  const updateEmergencyStatus = async (
    id: number,
    status: string,
    override = false,
    reason?: string
  ) => {
    try {
      await apiFetch(`/api/emergencies/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status, override, reason }),
      });
      addToast({ title: `Status updated to ${status}`, variant: "success" });
      await loadAll();
      if (selectedEmergency?.id === id) {
        const refreshed = emergencies.find((x) => x.id === id);
        if (refreshed) openEmergencyModal({ ...refreshed, status: status as any });
      }
    } catch (err: any) {
      addToast({ title: err.message, variant: "error" });
    }
  };

  const saveClassificationOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmergency) return;
    try {
      await apiFetch(`/api/emergencies/${selectedEmergency.id}/classification`, {
        method: "PATCH",
        body: JSON.stringify({
          category: overrideCat,
          priority: overridePriority,
          explanation: overrideReason || undefined,
        }),
      });
      addToast({
        title: "AI classification reviewed and updated",
        variant: "success",
      });
      setSelectedEmergency(null);
      await loadAll();
    } catch (err: any) {
      addToast({ title: err.message, variant: "error" });
    }
  };

  const saveReconciliation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmergency) return;
    try {
      await apiFetch(`/api/emergencies/${selectedEmergency.id}/reconcile`, {
        method: "PATCH",
        body: JSON.stringify({
          affectedPeople: Number(reconcileCount),
          reason: reconcileReason,
        }),
      });
      addToast({ title: "Affected count reconciled", variant: "success" });
      await loadAll();
      setSelectedEmergency(null);
    } catch (err: any) {
      addToast({ title: err.message, variant: "error" });
    }
  };

  const saveMedicalOps = async (confirmHandover = false) => {
    if (!selectedEmergency) return;
    try {
      const res = await apiFetch<{ medicalOperation: MedicalOperationRecord }>(
        `/api/emergencies/${selectedEmergency.id}/medical`,
        {
          method: "PATCH",
          body: JSON.stringify({
            hospitalName: medHospital,
            hospitalAddress: medHospitalAddr,
            medicalUrgency: medUrgency,
            medicalStatus: medStatus,
            ambulanceRequired: medAmbulance,
            confirmHandover,
          }),
        }
      );
      setSelectedDetail((prev) =>
        prev ? { ...prev, medicalOperation: res.medicalOperation } : prev
      );
      addToast({
        title: confirmHandover
          ? "Patient handover confirmed"
          : "Medical coordination updated",
        variant: "success",
      });
    } catch (err: any) {
      addToast({ title: err.message, variant: "error" });
    }
  };

  const assignTeamToEmergency = async (teamId: number) => {
    if (!allocEmergencyId) return;
    try {
      await apiFetch("/api/assignments", {
        method: "POST",
        body: JSON.stringify({
          emergencyId: allocEmergencyId,
          teamId,
          volunteerId: selectedVolunteerId ? Number(selectedVolunteerId) : null,
          notes: allocNotes,
          allowConcurrent,
        }),
      });
      addToast({
        title: "Rescue team assigned (human-approved)",
        variant: "success",
      });
      setAllocNotes("");
      await loadAll();
      const updated = await apiFetch<any>(`/api/emergencies/${allocEmergencyId}`);
      setAllocDetail(updated);
    } catch (err: any) {
      addToast({ title: err.message, variant: "error" });
    }
  };

  const updateTeamAvailability = async (id: number, availability: string) => {
    try {
      await apiFetch(`/api/rescue-teams/${id}/availability`, {
        method: "PATCH",
        body: JSON.stringify({
          availability,
          operationalStatus: availability === "available" ? "AVAILABLE" : undefined,
        }),
      });
      addToast({ title: "Team availability updated", variant: "success" });
      await loadAll();
    } catch (err: any) {
      addToast({ title: err.message, variant: "error" });
    }
  };

  const createTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/rescue-teams", {
        method: "POST",
        body: JSON.stringify(newTeam),
      });
      setNewTeam({
        teamName: "",
        leaderName: "",
        contact: "",
        latitude: "16.5062",
        longitude: "80.6480",
        capacity: "12",
        skills: "Flood, Medical",
      });
      addToast({ title: "Rescue team added", variant: "success" });
      await loadAll();
    } catch (err: any) {
      addToast({ title: err.message, variant: "error" });
    }
  };

  const createShelter = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/shelters", {
        method: "POST",
        body: JSON.stringify(newShelter),
      });
      setNewShelter({
        shelterName: "",
        address: "",
        latitude: "16.5062",
        longitude: "80.6480",
        capacity: "200",
        availableCapacity: "200",
      });
      addToast({ title: "Shelter created", variant: "success" });
      await loadAll();
    } catch (err: any) {
      addToast({ title: err.message, variant: "error" });
    }
  };

  const updateShelterCapacity = async (id: number, availableCapacity: number) => {
    try {
      await apiFetch(`/api/shelters/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ availableCapacity }),
      });
      addToast({ title: "Shelter capacity updated", variant: "success" });
      await loadAll();
    } catch (err: any) {
      addToast({ title: err.message, variant: "error" });
    }
  };

  const handleResetDemo = async () => {
    try {
      await apiFetch("/api/admin/demo/reset", { method: "POST" });
      addToast({
        title: "Demo data reset",
        description:
          "All demo records restored cleanly; real submissions preserved.",
        variant: "success",
      });
      await loadAll();
    } catch (err: any) {
      addToast({ title: err.message, variant: "error" });
    }
  };

  const exportCsv = () => {
    const header = [
      "EmergencyCode",
      "Category",
      "Priority",
      "Status",
      "AffectedPeople",
      "RescuedCount",
      "RemainingCount",
      "InjuredCount",
      "MissingCount",
      "RescueProgressPct",
      "Latitude",
      "Longitude",
      "Address",
      "AssignedTeams",
      "IsDemo",
      "CreatedAt",
    ];
    const rows = emergencies.map((e) => [
      e.emergencyCode,
      e.category,
      e.priority,
      e.status,
      e.affectedPeople,
      e.rescuedCount,
      e.remainingCount,
      e.injuredCount,
      e.missingCount,
      e.rescueProgressPct,
      e.latitude,
      e.longitude,
      `"${e.address.replace(/"/g, '""')}"`,
      `"${(e.assignedTeamNames?.join("; ") || e.assignedTeamName || "Unassigned").replace(/"/g, '""')}"`,
      e.isDemo,
      e.createdAt,
    ]);
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `rescuegrid-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredEmergencies = emergencies.filter((e) => {
    if (priorityFilter !== "All" && e.priority !== priorityFilter) return false;
    if (statusFilter !== "All" && e.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const hay =
        `${e.emergencyCode} ${e.category} ${e.description} ${e.address}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const totalPages = Math.max(
    1,
    Math.ceil(filteredEmergencies.length / pageSize)
  );
  const safePage = Math.min(page, totalPages);
  const pagedEmergencies = filteredEmergencies.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );

  const navItems: Array<{ id: AdminTab; label: string; icon: any }> = [
    { id: "overview", label: "1. Overview", icon: LayoutDashboard },
    { id: "emergencies", label: "2. Emergency Management", icon: ShieldAlert },
    { id: "map", label: "3. Live Rescue Map", icon: MapPin },
    { id: "teams", label: "4. Rescue Teams", icon: Shield },
    { id: "volunteers", label: "5. Volunteers", icon: Users },
    { id: "shelters", label: "6. Shelters", icon: Home },
    { id: "allocation", label: "7. Resource Allocation", icon: GitBranch },
    { id: "analytics", label: "8. AI Analytics", icon: Brain },
    { id: "reports", label: "9. Reports", icon: FileText },
    { id: "settings", label: "10. Settings & API", icon: Settings },
  ];

  return (
    <div className="min-h-[calc(100vh-64px)] flex bg-slate-50">
      {/* Sidebar */}
      <aside
        className={`${
          sidebarOpen ? "fixed inset-y-0 left-0 z-50 block" : "hidden"
        } lg:block w-64 shrink-0 bg-[#0B192C] text-slate-200 border-r border-slate-800`}
      >
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-cyan-400">
              Command Console
            </p>
            <p className="text-xs text-slate-400 truncate">{user.email}</p>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1 text-slate-400"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? "bg-cyan-500 text-[#0B192C]"
                    : "text-slate-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden px-3 py-1.5 rounded-lg bg-[#0B192C] text-white text-xs font-semibold"
            >
              Menu
            </button>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
              {navItems.find((n) => n.id === activeTab)?.label}
            </h1>
          </div>

          {stats && (
            <span className="text-xs text-slate-500 hidden sm:inline">
              Real SOS: <strong>{stats.realSubmissionsCount}</strong> • Demo
              SOS: <strong>{stats.demoSubmissionsCount}</strong>
            </span>
          )}
        </div>

        {/* 1. OVERVIEW */}
        {activeTab === "overview" && stats && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
              {[
                { label: "Total Emergencies", val: stats.totalEmergencies, accent: "border-t-slate-800" },
                { label: "Active Emergencies", val: stats.activeEmergencies, accent: "border-t-amber-500 text-amber-700" },
                { label: "Critical Active", val: stats.criticalEmergencies, accent: "border-t-red-600 text-red-700" },
                { label: "Total Affected", val: stats.totalAffectedPeople, accent: "border-t-slate-600" },
                { label: "Total Rescued", val: stats.totalRescuedPeople, accent: "border-t-emerald-600 text-emerald-700" },
                { label: "Remaining", val: stats.totalRemainingPeople, accent: "border-t-orange-500 text-orange-700" },
                { label: "Injured", val: stats.totalInjuredPeople, accent: "border-t-rose-500 text-rose-700" },
                { label: "Missing", val: stats.totalMissingPeople, accent: "border-t-red-400 text-red-600" },
                { label: "Avail Teams", val: stats.availableRescueTeams, accent: "border-t-blue-500 text-blue-700" },
                { label: "Dispatched Teams", val: stats.dispatchedRescueTeams, accent: "border-t-indigo-600 text-indigo-700" },
                { label: "Completed Ops", val: stats.completedRescueOperations, accent: "border-t-teal-600 text-teal-700" },
                { label: "Avail Volunteers", val: stats.availableVolunteers, accent: "border-t-cyan-500 text-cyan-700" },
              ].map((card) => (
                <div
                  key={card.label}
                  className={`bg-white rounded-xl border border-slate-200 border-t-4 ${card.accent} p-4 shadow-2xs`}
                >
                  <p className="text-[11px] font-semibold text-slate-500 uppercase">
                    {card.label}
                  </p>
                  <p className="text-2xl font-extrabold mt-1">{card.val}</p>
                </div>
              ))}
            </div>

            {analytics && (
              <div className="grid lg:grid-cols-2 gap-6">
                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
                  <h2 className="text-sm font-bold text-slate-900 mb-4">
                    Emergencies by Category
                  </h2>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analytics.byCategory}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="value" fill="#0284C7" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
                  <h2 className="text-sm font-bold text-slate-900 mb-4">
                    Priority Distribution
                  </h2>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={analytics.byPriority}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          outerRadius={88}
                          label
                        >
                          {analytics.byPriority.map((entry: any) => (
                            <Cell
                              key={entry.name}
                              fill={PRIORITY_COLORS[entry.name] || "#64748B"}
                            />
                          ))}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            )}

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold text-slate-900">
                  Live Rescue Progress Monitoring
                </h2>
                <button
                  onClick={() => setActiveTab("emergencies")}
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  Manage All →
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 uppercase">
                    <tr>
                      <th className="py-2.5 px-3">ID</th>
                      <th className="py-2.5 px-3">Category</th>
                      <th className="py-2.5 px-3">Priority</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Rescue Progress</th>
                      <th className="py-2.5 px-3">Location</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {emergencies.slice(0, 6).map((e) => (
                      <tr key={e.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-mono font-bold">
                          {e.emergencyCode} {e.isDemo && <DemoBadge />}
                        </td>
                        <td className="py-2.5 px-3 font-medium">{e.category}</td>
                        <td className="py-2.5 px-3">
                          <PriorityBadge priority={e.priority} />
                        </td>
                        <td className="py-2.5 px-3">
                          <StatusBadge status={e.status} />
                        </td>
                        <td className="py-2.5 px-3 min-w-[160px]">
                          <div className="flex justify-between text-[11px] mb-1">
                            <span>
                              {e.rescuedCount}/{e.affectedPeople} rescued
                            </span>
                            <span className="font-bold">
                              {e.rescueProgressPct}%
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-emerald-600"
                              style={{ width: `${e.rescueProgressPct}%` }}
                            />
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 truncate max-w-[200px]">
                          {e.address}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* 2. EMERGENCY MANAGEMENT */}
        {activeTab === "emergencies" && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap gap-3 items-center">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search ID, address, or description..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <select
                value={priorityFilter}
                onChange={(e) => {
                  setPriorityFilter(e.target.value);
                  setPage(1);
                }}
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              >
                <option value="All">All Priorities</option>
                {PRIORITY_LEVELS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              >
                <option value="All">All Statuses</option>
                {EMERGENCY_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s.replace(/_/g, " ")}
                  </option>
                ))}
              </select>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 uppercase">
                  <tr>
                    <th className="py-3 px-4">ID</th>
                    <th className="py-3 px-4">Category & Desc</th>
                    <th className="py-3 px-4">Progress</th>
                    <th className="py-3 px-4">AI Priority</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Team(s)</th>
                    <th className="py-3 px-4">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedEmergencies.map((e) => (
                    <tr key={e.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono font-bold whitespace-nowrap">
                        <div>{e.emergencyCode}</div>
                        {e.isDemo && <DemoBadge />}
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <p className="font-bold text-slate-900">
                          {e.category} ({e.affectedPeople} affected)
                        </p>
                        <p className="text-slate-600 line-clamp-2 mt-0.5">
                          {e.description}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {e.address}
                        </p>
                      </td>
                      <td className="py-3 px-4 min-w-[140px]">
                        <div className="text-[11px] space-y-0.5">
                          <span className="font-bold text-emerald-700">
                            {e.rescuedCount} rescued
                          </span>{" "}
                          /{" "}
                          <span className="text-amber-700">
                            {e.remainingCount} left
                          </span>
                          <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-emerald-600"
                              style={{ width: `${e.rescueProgressPct}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 space-y-1">
                        <PriorityBadge priority={e.priority} />
                        <div>
                          <ClassificationMethodBadge
                            method={e.classificationMethod}
                          />
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge status={e.status} />
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {e.assignedTeamNames?.length
                          ? e.assignedTeamNames.join(", ")
                          : e.assignedTeamName || "Unassigned"}
                      </td>
                      <td className="py-3 px-4 space-x-2 whitespace-nowrap">
                        <button
                          onClick={() => openEmergencyModal(e)}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-700 cursor-pointer"
                        >
                          Details / Verify
                        </button>
                        <button
                          onClick={() => {
                            setAllocEmergencyId(e.id);
                            setActiveTab("allocation");
                          }}
                          className="px-2.5 py-1 rounded-lg bg-cyan-500 text-[#0B192C] font-bold hover:bg-cyan-400 cursor-pointer"
                        >
                          Assign
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Pagination */}
              <div className="p-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
                <span>
                  Showing {pagedEmergencies.length} of{" "}
                  {filteredEmergencies.length} incidents (Page {safePage} of{" "}
                  {totalPages})
                </span>
                <div className="flex gap-2">
                  <button
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 rounded border border-slate-300 disabled:opacity-40 cursor-pointer"
                  >
                    Prev
                  </button>
                  <button
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="px-3 py-1 rounded border border-slate-300 disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>

            {/* Detail, Verification, Medical, Reconciliation & History Modal */}
            {selectedEmergency && (
              <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
                <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="font-bold text-slate-900 text-base">
                        Incident Control: {selectedEmergency.emergencyCode}
                      </h3>
                      <p className="text-xs text-slate-500">
                        Contact: {selectedEmergency.contactInfo || "N/A"} •{" "}
                        {selectedEmergency.address}
                      </p>
                    </div>
                    <button
                      onClick={() => setSelectedEmergency(null)}
                      className="p-1 text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <p className="text-xs text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200">
                    {selectedEmergency.description}
                  </p>

                  {selectedEmergency.imageUrl && (
                    <img
                      src={selectedEmergency.imageUrl}
                      alt="Uploaded incident"
                      className="w-full h-44 object-cover rounded-xl border border-slate-200"
                    />
                  )}

                  {/* Admin Status Override with Audit */}
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <p className="text-xs font-bold text-slate-800 uppercase">
                      Status Control & Admin Override (Audited)
                    </p>
                    <div className="grid sm:grid-cols-3 gap-2">
                      <select
                        value={statusOverrideVal}
                        onChange={(e) => setStatusOverrideVal(e.target.value)}
                        className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                      >
                        {EMERGENCY_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s.replace(/_/g, " ")}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={statusOverrideReason}
                        onChange={(e) =>
                          setStatusOverrideReason(e.target.value)
                        }
                        placeholder="Audit reason..."
                        className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateEmergencyStatus(
                            selectedEmergency.id,
                            statusOverrideVal,
                            true,
                            statusOverrideReason ||
                              "Administrator status verification/override"
                          )
                        }
                        className="px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold cursor-pointer"
                      >
                        Apply Status
                      </button>
                    </div>
                  </div>

                  {/* Medical Rescue Coordination */}
                  <div className="p-3.5 rounded-xl bg-orange-50/60 border border-orange-200 space-y-2.5">
                    <p className="text-xs font-bold text-orange-900 uppercase flex items-center gap-1.5">
                      <HeartPulse className="w-4 h-4 text-orange-600" />
                      Medical Rescue Coordination (Injured:{" "}
                      {selectedEmergency.injuredCount})
                    </p>
                    <div className="grid sm:grid-cols-2 gap-2 text-xs">
                      <input
                        placeholder="Assigned Hospital Name"
                        value={medHospital}
                        onChange={(e) => setMedHospital(e.target.value)}
                        className="px-3 py-2 rounded-lg border border-orange-200 bg-white"
                      />
                      <input
                        placeholder="Hospital Address"
                        value={medHospitalAddr}
                        onChange={(e) => setMedHospitalAddr(e.target.value)}
                        className="px-3 py-2 rounded-lg border border-orange-200 bg-white"
                      />
                      <select
                        value={medUrgency}
                        onChange={(e) => setMedUrgency(e.target.value)}
                        className="px-3 py-2 rounded-lg border border-orange-200 bg-white"
                      >
                        {MEDICAL_URGENCIES.map((u) => (
                          <option key={u} value={u}>
                            Urgency: {u}
                          </option>
                        ))}
                      </select>
                      <select
                        value={medStatus}
                        onChange={(e) => setMedStatus(e.target.value)}
                        className="px-3 py-2 rounded-lg border border-orange-200 bg-white"
                      >
                        {MEDICAL_OPERATION_STATUSES.filter(
                          (s) => s !== "PATIENT_HANDOVER_CONFIRMED"
                        ).map((s) => (
                          <option key={s} value={s}>
                            {s.replace(/_/g, " ")}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={medAmbulance}
                          onChange={(e) => setMedAmbulance(e.target.checked)}
                        />
                        Ambulance Required
                      </label>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => saveMedicalOps(false)}
                          className="px-3 py-1.5 rounded-lg bg-orange-600 text-white font-bold cursor-pointer"
                        >
                          Save Medical Plan
                        </button>
                        <button
                          type="button"
                          onClick={() => saveMedicalOps(true)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
                        >
                          Confirm Patient Handover
                        </button>
                      </div>
                    </div>
                    {selectedDetail?.medicalOperation?.handoverConfirmed && (
                      <p className="text-[11px] font-bold text-emerald-700">
                        ✓ Patient Handover Confirmed at{" "}
                        {selectedDetail.medicalOperation.handoverConfirmedAt
                          ? new Date(
                              selectedDetail.medicalOperation.handoverConfirmedAt
                            ).toLocaleString()
                          : ""}
                      </p>
                    )}
                  </div>

                  {/* Admin Affected Count Reconciliation */}
                  <form
                    onSubmit={saveReconciliation}
                    className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
                  >
                    <p className="text-xs font-bold text-slate-800 uppercase">
                      Reconcile Total Affected Count
                    </p>
                    <div className="grid sm:grid-cols-3 gap-2">
                      <input
                        type="number"
                        min={selectedEmergency.rescuedCount}
                        value={reconcileCount}
                        onChange={(e) => setReconcileCount(e.target.value)}
                        className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                      />
                      <input
                        required
                        placeholder="Reconciliation reason..."
                        value={reconcileReason}
                        onChange={(e) => setReconcileReason(e.target.value)}
                        className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                      />
                      <button
                        type="submit"
                        className="px-3 py-2 rounded-lg bg-slate-800 text-white text-xs font-bold cursor-pointer"
                      >
                        Reconcile Count
                      </button>
                    </div>
                  </form>

                  {/* Immutable Rescue Update & Status Audit History */}
                  {selectedDetail && (
                    <div className="grid sm:grid-cols-2 gap-3 text-xs">
                      <div className="p-3 rounded-xl border border-slate-200 space-y-1.5 max-h-44 overflow-y-auto">
                        <p className="font-bold text-slate-800">
                          Rescue Updates ({selectedDetail.rescueUpdates.length})
                        </p>
                        {selectedDetail.rescueUpdates.length === 0 ? (
                          <p className="text-slate-400">No rescue updates yet.</p>
                        ) : (
                          selectedDetail.rescueUpdates.map((u) => (
                            <div
                              key={u.id}
                              className="p-2 rounded bg-slate-50 border border-slate-100"
                            >
                              <p className="font-semibold">
                                {u.teamName}: +{u.newlyRescued} rescued, +
                                {u.newlyInjured} injured
                              </p>
                              <p className="text-slate-500">
                                {u.teamStatus} • {u.notes}
                              </p>
                            </div>
                          ))
                        )}
                      </div>
                      <div className="p-3 rounded-xl border border-slate-200 space-y-1.5 max-h-44 overflow-y-auto">
                        <p className="font-bold text-slate-800">
                          Status Audit ({selectedDetail.statusHistory.length})
                        </p>
                        {selectedDetail.statusHistory.length === 0 ? (
                          <p className="text-slate-400">No status history.</p>
                        ) : (
                          selectedDetail.statusHistory.map((h) => (
                            <div
                              key={h.id}
                              className="p-2 rounded bg-slate-50 border border-slate-100"
                            >
                              <p className="font-semibold">
                                {h.previousStatus || "NEW"} → {h.newStatus}
                                {h.isAdminOverride ? " (Override)" : ""}
                              </p>
                              <p className="text-slate-500">{h.reason}</p>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}

                  {/* AI Classification Review */}
                  <form
                    onSubmit={saveClassificationOverride}
                    className="space-y-3 pt-2 border-t border-slate-200"
                  >
                    <p className="text-xs font-bold text-slate-800 uppercase">
                      AI Classification Review & Override
                    </p>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Category
                        </label>
                        <select
                          value={overrideCat}
                          onChange={(e) => setOverrideCat(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                        >
                          {EMERGENCY_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Priority
                        </label>
                        <select
                          value={overridePriority}
                          onChange={(e) => setOverridePriority(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                        >
                          {PRIORITY_LEVELS.map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                      placeholder="Optional note for override audit trail..."
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                    />
                    <button
                      type="submit"
                      className="w-full py-2.5 rounded-xl bg-[#0B192C] text-white text-xs font-bold cursor-pointer"
                    >
                      Save Verified Classification
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 3. LIVE RESCUE MAP */}
        {activeTab === "map" && <LiveRescueMap heightClass="h-[600px]" />}

        {/* 4. RESCUE TEAM MANAGEMENT */}
        {activeTab === "teams" && (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-2xs">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 uppercase">
                  <tr>
                    <th className="py-3 px-4">Team</th>
                    <th className="py-3 px-4">Leader & Contact</th>
                    <th className="py-3 px-4">Location Monitoring</th>
                    <th className="py-3 px-4">Operational Status</th>
                    <th className="py-3 px-4">Availability</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {teams.map((t) => (
                    <tr key={t.id}>
                      <td className="py-3 px-4 font-bold text-slate-900">
                        {t.teamName} {t.isDemo && <DemoBadge />}
                      </td>
                      <td className="py-3 px-4">
                        <p>{t.leaderName}</p>
                        <p className="text-slate-500">{t.contact}</p>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px]">
                        <div>
                          {t.latitude.toFixed(4)}, {t.longitude.toFixed(4)}
                        </div>
                        <div className="font-sans text-slate-400">
                          {t.lastGpsUpdate
                            ? `Updated: ${new Date(t.lastGpsUpdate).toLocaleTimeString()}`
                            : "Static base"}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge status={t.operationalStatus} />
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={t.availability}
                          onChange={(e) =>
                            updateTeamAvailability(t.id, e.target.value)
                          }
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                        >
                          <option value="available">Available</option>
                          <option value="deployed">Deployed</option>
                          <option value="unavailable">Unavailable</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <form
              onSubmit={createTeam}
              className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 space-y-3 self-start shadow-2xs"
            >
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-cyan-600" /> Add Rescue Team
              </h3>
              <input
                required
                placeholder="Team Name"
                value={newTeam.teamName}
                onChange={(e) =>
                  setNewTeam({ ...newTeam, teamName: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
              <input
                required
                placeholder="Leader Name"
                value={newTeam.leaderName}
                onChange={(e) =>
                  setNewTeam({ ...newTeam, leaderName: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
              <input
                required
                placeholder="Contact Number"
                value={newTeam.contact}
                onChange={(e) =>
                  setNewTeam({ ...newTeam, contact: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  placeholder="Lat"
                  value={newTeam.latitude}
                  onChange={(e) =>
                    setNewTeam({ ...newTeam, latitude: e.target.value })
                  }
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                />
                <input
                  required
                  placeholder="Lng"
                  value={newTeam.longitude}
                  onChange={(e) =>
                    setNewTeam({ ...newTeam, longitude: e.target.value })
                  }
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                />
              </div>
              <input
                required
                type="number"
                placeholder="Capacity"
                value={newTeam.capacity}
                onChange={(e) =>
                  setNewTeam({ ...newTeam, capacity: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
              <input
                required
                placeholder="Skills (e.g., Flood, Medical)"
                value={newTeam.skills}
                onChange={(e) =>
                  setNewTeam({ ...newTeam, skills: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[#0B192C] text-white text-xs font-bold cursor-pointer"
              >
                Create Rescue Team
              </button>
            </form>
          </div>
        )}

        {/* 5. VOLUNTEER MANAGEMENT */}
        {activeTab === "volunteers" && (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-2xs">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 uppercase">
                <tr>
                  <th className="py-3 px-4">Volunteer</th>
                  <th className="py-3 px-4">Skills</th>
                  <th className="py-3 px-4">Location & Map Consent</th>
                  <th className="py-3 px-4">Availability</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {volunteers.map((v) => (
                  <tr key={v.id}>
                    <td className="py-3 px-4">
                      <p className="font-bold text-slate-900">
                        {v.name} {v.isDemo && <DemoBadge />}
                      </p>
                      <p className="text-slate-500">
                        {v.email} • {v.phone}
                      </p>
                    </td>
                    <td className="py-3 px-4">{v.skills}</td>
                    <td className="py-3 px-4">
                      <p>{v.location}</p>
                      <span
                        className={`text-[11px] font-semibold ${
                          v.locationConsent
                            ? "text-emerald-700"
                            : "text-slate-400"
                        }`}
                      >
                        {v.locationConsent
                          ? "GPS Shared (Consented)"
                          : "GPS Private"}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span className="px-2.5 py-1 rounded-full bg-slate-100 font-semibold capitalize">
                        {v.availability}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 6. SHELTER MANAGEMENT */}
        {activeTab === "shelters" && (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 overflow-x-auto shadow-2xs">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 uppercase">
                  <tr>
                    <th className="py-3 px-4">Shelter</th>
                    <th className="py-3 px-4">Address</th>
                    <th className="py-3 px-4">Total Cap</th>
                    <th className="py-3 px-4">Available Beds</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shelters.map((s) => (
                    <tr key={s.id}>
                      <td className="py-3 px-4 font-bold text-slate-900">
                        {s.shelterName} {s.isDemo && <DemoBadge />}
                      </td>
                      <td className="py-3 px-4 text-slate-600">{s.address}</td>
                      <td className="py-3 px-4">{s.capacity}</td>
                      <td className="py-3 px-4">
                        <input
                          type="number"
                          defaultValue={s.availableCapacity}
                          min={0}
                          max={s.capacity}
                          onBlur={(e) => {
                            const val = Number(e.target.value);
                            if (val !== s.availableCapacity) {
                              updateShelterCapacity(s.id, val);
                            }
                          }}
                          className="w-20 px-2 py-1 rounded border border-slate-300 text-xs"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <form
              onSubmit={createShelter}
              className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 space-y-3 self-start shadow-2xs"
            >
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-emerald-600" /> Add Emergency
                Shelter
              </h3>
              <input
                required
                placeholder="Shelter Name"
                value={newShelter.shelterName}
                onChange={(e) =>
                  setNewShelter({ ...newShelter, shelterName: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
              <input
                required
                placeholder="Address"
                value={newShelter.address}
                onChange={(e) =>
                  setNewShelter({ ...newShelter, address: e.target.value })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  placeholder="Lat"
                  value={newShelter.latitude}
                  onChange={(e) =>
                    setNewShelter({ ...newShelter, latitude: e.target.value })
                  }
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                />
                <input
                  required
                  placeholder="Lng"
                  value={newShelter.longitude}
                  onChange={(e) =>
                    setNewShelter({ ...newShelter, longitude: e.target.value })
                  }
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  type="number"
                  placeholder="Capacity"
                  value={newShelter.capacity}
                  onChange={(e) =>
                    setNewShelter({ ...newShelter, capacity: e.target.value })
                  }
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
                <input
                  required
                  type="number"
                  placeholder="Available"
                  value={newShelter.availableCapacity}
                  onChange={(e) =>
                    setNewShelter({
                      ...newShelter,
                      availableCapacity: e.target.value,
                    })
                  }
                  className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
              >
                Create Shelter
              </button>
            </form>
          </div>
        )}

        {/* 7. SMART RESOURCE ALLOCATION */}
        {activeTab === "allocation" && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Smart Geospatial Resource Allocation (Multi-Team Capable)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Teams are ranked by Haversine distance, availability, capacity,
                  and skill match. Assignments require explicit admin approval.
                </p>
              </div>

              <select
                value={allocEmergencyId || ""}
                onChange={(e) => setAllocEmergencyId(Number(e.target.value))}
                className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white min-w-[260px]"
              >
                {emergencies.map((emg) => (
                  <option key={emg.id} value={emg.id}>
                    {emg.emergencyCode} — {emg.category} ({emg.priority}) [
                    {emg.status}]
                  </option>
                ))}
              </select>
            </div>

            {allocDetail && (
              <div className="grid lg:grid-cols-12 gap-6">
                <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h3 className="text-sm font-bold text-slate-900">
                      Recommended Rescue Teams for{" "}
                      <span className="font-mono text-blue-700">
                        {allocDetail.emergency.emergencyCode}
                      </span>{" "}
                      ({allocDetail.emergency.remainingCount} remaining)
                    </h3>
                    <PriorityBadge priority={allocDetail.emergency.priority} />
                  </div>

                  {allocDetail.assignments &&
                    allocDetail.assignments.length > 0 && (
                      <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-xs space-y-1">
                        <p className="font-bold text-indigo-950">
                          Currently Assigned Units (
                          {allocDetail.assignments.length}):
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {allocDetail.assignments.map((a: any) => (
                            <span
                              key={a.id}
                              className="px-2.5 py-1 rounded-lg bg-white border border-indigo-200 font-semibold"
                            >
                              {a.team?.teamName || "Volunteer"} ({a.status}) —
                              Rescued: {a.rescuedByTeam}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                  <div className="grid sm:grid-cols-2 gap-3">
                    <select
                      value={selectedVolunteerId}
                      onChange={(e) => setSelectedVolunteerId(e.target.value)}
                      className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                    >
                      <option value="">
                        Optional: Attach Available Volunteer
                      </option>
                      {volunteers
                        .filter((v) => v.availability === "available")
                        .map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.name} — {v.skills}
                          </option>
                        ))}
                    </select>
                    <input
                      type="text"
                      value={allocNotes}
                      onChange={(e) => setAllocNotes(e.target.value)}
                      placeholder="Assignment notes for team..."
                      className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowConcurrent}
                      onChange={(e) => setAllowConcurrent(e.target.checked)}
                    />
                    Allow reassigning busy team (concurrent override)
                  </label>

                  <div className="space-y-3">
                    {allocDetail.recommendedTeams.map((t) => (
                      <div
                        key={t.id}
                        className="p-4 rounded-xl border border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1 text-xs">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-sm text-slate-900">
                              {t.teamName}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-cyan-100 text-cyan-800 font-bold">
                              Score: {t.suitabilityScore}
                            </span>
                            <StatusBadge status={t.operationalStatus} />
                          </div>
                          <p className="text-slate-600">
                            Distance:{" "}
                            <strong className="font-mono">
                              {t.distanceKm} km
                            </strong>{" "}
                            • Capacity: {t.capacity} •{" "}
                            {t.skillMatch
                              ? "✓ Category Skill Match"
                              : "General Support"}
                          </p>
                          <p className="text-slate-500">Skills: {t.skills}</p>
                        </div>

                        <button
                          onClick={() => assignTeamToEmergency(t.id)}
                          className="px-4 py-2 rounded-xl bg-[#0B192C] hover:bg-[#16325B] text-white text-xs font-bold shrink-0 cursor-pointer"
                        >
                          Approve & Assign Team
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-4 space-y-4">
                  <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                    <h3 className="text-sm font-bold text-slate-900">
                      Nearest Safe Shelters
                    </h3>
                    {allocDetail.nearbyShelters.slice(0, 4).map((s) => (
                      <div
                        key={s.id}
                        className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                      >
                        <div className="flex justify-between font-semibold">
                          <span>{s.shelterName}</span>
                          <span className="font-mono text-emerald-700">
                            {s.distanceKm} km
                          </span>
                        </div>
                        <p className="text-slate-500 mt-0.5">
                          Beds: {s.availableCapacity} / {s.capacity}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2.5">
                    <h3 className="text-sm font-bold text-slate-900">
                      Available Emergency Resources
                    </h3>
                    {resources.map((r) => (
                      <div
                        key={r.id}
                        className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs flex justify-between"
                      >
                        <div>
                          <p className="font-semibold">{r.resourceName}</p>
                          <p className="text-slate-500">{r.location}</p>
                        </div>
                        <span className="font-mono font-bold text-slate-800">
                          x{r.quantity}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 8. AI ANALYTICS */}
        {activeTab === "analytics" && analytics && (
          <div className="space-y-6">
            <div className="grid sm:grid-cols-3 gap-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-5">
                <p className="text-xs text-slate-500 uppercase font-semibold">
                  Active AI Engine
                </p>
                <p className="text-lg font-bold text-slate-900 mt-1">
                  {analytics.aiConfig.provider}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {analytics.aiConfig.model}
                </p>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-5">
                <p className="text-xs text-slate-500 uppercase font-semibold">
                  Total Affected People Reported
                </p>
                <p className="text-2xl font-extrabold text-slate-900 mt-1">
                  {analytics.totalAffectedPeople}
                </p>
              </div>
              <div className="bg-white rounded-2xl border border-slate-200 p-5">
                <p className="text-xs text-slate-500 uppercase font-semibold">
                  Classification Audit Records
                </p>
                <p className="text-2xl font-extrabold text-slate-900 mt-1">
                  {analytics.recentAiAnalyses.length}
                </p>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <h3 className="text-sm font-bold text-slate-900 mb-4">
                Classification Method Breakdown
              </h3>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.byClassificationMethod}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="value" fill="#06B6D4" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 overflow-x-auto">
              <h3 className="text-sm font-bold text-slate-900 mb-3">
                Recent AI Triage & Vision Logs
              </h3>
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 uppercase">
                  <tr>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Category / Priority</th>
                    <th className="py-2.5 px-3">Method</th>
                    <th className="py-2.5 px-3">Explanation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analytics.recentAiAnalyses.map((a: any) => (
                    <tr key={a.id}>
                      <td className="py-2.5 px-3 font-mono">
                        {a.analysisType}
                      </td>
                      <td className="py-2.5 px-3">
                        {a.category} • <PriorityBadge priority={a.priority} />
                      </td>
                      <td className="py-2.5 px-3">
                        <ClassificationMethodBadge
                          method={a.classificationMethod}
                        />
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 max-w-md">
                        {a.explanation}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 9. REPORTS */}
        {activeTab === "reports" && stats && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Operational Situation Report
                </h2>
                <p className="text-xs text-slate-500">
                  Export live PostgreSQL incident & rescue progress logs as CSV
                  or print briefing.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={exportCsv}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B192C] text-white text-xs font-bold cursor-pointer"
                >
                  <Download className="w-4 h-4" /> Export CSV
                </button>
                <button
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  <Printer className="w-4 h-4" /> Print Briefing
                </button>
              </div>
            </div>

            <div className="grid sm:grid-cols-4 gap-4 text-xs">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-slate-500">Total Logged Emergencies</p>
                <p className="text-xl font-bold mt-1">
                  {stats.totalEmergencies}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
                <p className="text-emerald-700">Total People Rescued</p>
                <p className="text-xl font-bold text-emerald-700 mt-1">
                  {stats.totalRescuedPeople} / {stats.totalAffectedPeople}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-slate-500">Completion Rate</p>
                <p className="text-xl font-bold mt-1">
                  {stats.totalEmergencies > 0
                    ? Math.round(
                        (stats.completedRescueOperations /
                          stats.totalEmergencies) *
                          100
                      )
                    : 0}
                  %
                </p>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-slate-500">Active Shelters / Resources</p>
                <p className="text-xl font-bold mt-1">
                  {stats.totalShelters} / {stats.totalResources}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* 10. SETTINGS & API DOCS */}
        {activeTab === "settings" && (
          <div className="space-y-6">
            <div className="grid md:grid-cols-2 gap-6">
              <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
                <h2 className="text-base font-bold text-slate-900">
                  Demo Dataset Management
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Reset all hackathon demonstration records without removing
                  real user registrations or real SOS submissions.
                </p>
                <button
                  onClick={handleResetDemo}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  Reset Demo Data
                </button>
              </div>

              {analytics && (
                <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-2 text-xs">
                  <h2 className="text-base font-bold text-slate-900">
                    System Environment Status
                  </h2>
                  <p className="flex items-center gap-2 text-slate-700">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    Database Engine:{" "}
                    <strong className="uppercase">
                      {analytics.databaseMode}
                    </strong>
                  </p>
                  <p className="text-slate-700">
                    AI Text/Vision Provider:{" "}
                    <strong>{analytics.aiConfig.provider}</strong> (
                    {analytics.aiConfig.model})
                  </p>
                  <p className="text-slate-500 pt-1">
                    Configure{" "}
                    <code className="bg-slate-100 px-1">OPENAI_API_KEY</code> or{" "}
                    <code className="bg-slate-100 px-1">GEMINI_API_KEY</code> in{" "}
                    <code className="bg-slate-100 px-1">.env</code> to switch
                    from rule-based fallback to external LLM/Vision APIs.
                  </p>
                </div>
              )}
            </div>

            {apiDocs && (
              <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3 overflow-x-auto">
                <h2 className="text-base font-bold text-slate-900">
                  REST API Reference ({apiDocs.service})
                </h2>
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 uppercase">
                    <tr>
                      <th className="py-2 px-3">Method</th>
                      <th className="py-2 px-3">Endpoint</th>
                      <th className="py-2 px-3">Access</th>
                      <th className="py-2 px-3">Description</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {apiDocs.endpoints.map((ep: any) => (
                      <tr key={`${ep.method}-${ep.path}`}>
                        <td className="py-2 px-3 font-mono font-bold text-blue-700">
                          {ep.method}
                        </td>
                        <td className="py-2 px-3 font-mono">{ep.path}</td>
                        <td className="py-2 px-3">{ep.auth}</td>
                        <td className="py-2 px-3 text-slate-600">
                          {ep.description}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
