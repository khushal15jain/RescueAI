import { useEffect, useState, useCallback } from "react";
import {
  ShieldAlert,
  MapPin,
  Home,
  Bot,
  Clock,
  CheckCircle2,
  User as UserIcon,
  Crosshair,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import {
  apiFetch,
  type EmergencyRequest,
  type Shelter,
  type RescueUpdateRecord,
  type MedicalOperationRecord,
} from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useRouter } from "@/lib/router";
import {
  PriorityBadge,
  StatusBadge,
  DemoBadge,
  ClassificationMethodBadge,
} from "@/components/ui/Badges";

const CITIZEN_TIMELINE_STEPS = [
  { key: "REPORTED", label: "Received" },
  { key: "UNDER_REVIEW", label: "Verified" },
  { key: "TEAM_ASSIGNED", label: "Assigned" },
  { key: "TEAM_DISPATCHED", label: "Dispatched" },
  { key: "TEAM_ARRIVED", label: "Arrived" },
  { key: "RESCUE_IN_PROGRESS", label: "In Progress" },
  { key: "PARTIALLY_RESCUED", label: "Rescuing" },
  { key: "RESCUE_COMPLETED", label: "Completed" },
  { key: "INCIDENT_CLOSED", label: "Closed" },
];

export function CitizenDashboard() {
  const {
    user,
    lastRealtimeTick,
    subscribeEmergency,
    unsubscribeEmergency,
    addToast,
  } = useAuth();
  const { navigate } = useRouter();
  const [requests, setRequests] = useState<EmergencyRequest[]>([]);
  const [shelters, setShelters] = useState<Shelter[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [detailData, setDetailData] = useState<{
    rescueUpdates: RescueUpdateRecord[];
    medicalOperation: MedicalOperationRecord | null;
  } | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [emgRes, shelterRes] = await Promise.all([
        apiFetch<{ emergencies: EmergencyRequest[] }>(
          "/api/emergencies?mine=true"
        ),
        apiFetch<{ shelters: Shelter[] }>("/api/shelters?lat=16.5062&lng=80.648"),
      ]);
      setRequests(emgRes.emergencies);
      setShelters(shelterRes.shelters);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) loadData();
  }, [user, loadData, lastRealtimeTick]);

  // Subscribe to emergency-specific WebSocket updates
  useEffect(() => {
    const ids = requests.map((r) => r.id);
    for (const id of ids) subscribeEmergency(id);
    return () => {
      for (const id of ids) unsubscribeEmergency(id);
    };
  }, [requests, subscribeEmergency, unsubscribeEmergency]);

  useEffect(() => {
    if (!expandedId) return;
    apiFetch<{
      rescueUpdates: RescueUpdateRecord[];
      medicalOperation: MedicalOperationRecord | null;
    }>(`/api/emergencies/${expandedId}`)
      .then((res) =>
        setDetailData({
          rescueUpdates: res.rescueUpdates || [],
          medicalOperation: res.medicalOperation || null,
        })
      )
      .catch(() => {});
  }, [expandedId, lastRealtimeTick]);

  const sortSheltersByGps = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const res = await apiFetch<{ shelters: Shelter[] }>(
          `/api/shelters?lat=${pos.coords.latitude}&lng=${pos.coords.longitude}`
        );
        setShelters(res.shelters);
        addToast({
          title: "Nearby shelters updated for your GPS location",
          variant: "success",
        });
      },
      () => {
        addToast({
          title: "Could not access GPS",
          variant: "warning",
        });
      }
    );
  };

  if (!user) return null;

  const isClosed = (s: string) =>
    s === "RESCUE_COMPLETED" || s === "INCIDENT_CLOSED" || s === "REJECTED";

  const activeRequests = requests.filter((r) => !isClosed(r.status));
  const historyRequests = requests.filter((r) => isClosed(r.status));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Welcome + Big SOS Action */}
      <div className="bg-[#0B192C] text-white rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-md">
        <div className="space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wider text-cyan-400">
            Citizen Emergency Tracking Portal
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold">
            Welcome, {user.name}
          </h1>
          <p className="text-sm text-slate-300 max-w-xl">
            Submit an SOS request, monitor live rescue progress and counts in
            real time, locate nearest shelters, or ask our English/Telugu AI
            Assistant for help.
          </p>
        </div>

        <div className="flex flex-wrap gap-3 shrink-0">
          <button
            onClick={() => navigate("/sos")}
            className="inline-flex items-center gap-2 px-6 py-4 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-base shadow-lg shadow-red-600/30 cursor-pointer"
          >
            <ShieldAlert className="w-5 h-5" />
            SUBMIT EMERGENCY SOS
          </button>
          <button
            onClick={() => navigate("/assistant")}
            className="inline-flex items-center gap-2 px-4 py-4 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-sm cursor-pointer"
          >
            <Bot className="w-4 h-4 text-cyan-300" />
            AI Assistant
          </button>
        </div>
      </div>

      {/* Active Requests with Live Rescue Timeline */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Clock className="w-5 h-5 text-cyan-600" />
                Active Emergency Requests ({activeRequests.length})
              </h2>
              <button
                onClick={() => navigate("/map")}
                className="text-xs font-semibold text-blue-600 hover:underline flex items-center gap-1"
              >
                <MapPin className="w-3.5 h-3.5" /> View Live Map
              </button>
            </div>

            {loading ? (
              <p className="text-sm text-slate-500 py-6 text-center">
                Loading your requests...
              </p>
            ) : activeRequests.length === 0 ? (
              <div className="p-8 text-center rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
                <p className="text-sm font-semibold text-slate-800">
                  No active emergency requests
                </p>
                <p className="text-xs text-slate-500">
                  If you or someone nearby needs help, use the Submit Emergency
                  SOS button above.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {activeRequests.map((req) => {
                  const stepIdx = CITIZEN_TIMELINE_STEPS.findIndex(
                    (s) => s.key === req.status
                  );
                  const isExpanded = expandedId === req.id;

                  return (
                    <div
                      key={req.id}
                      className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-900 text-white">
                            {req.emergencyCode}
                          </span>
                          <span className="font-bold text-sm text-slate-900">
                            {req.category}
                          </span>
                          {req.isDemo && <DemoBadge />}
                        </div>
                        <div className="flex items-center gap-2">
                          <PriorityBadge priority={req.priority} />
                          <StatusBadge status={req.status} />
                        </div>
                      </div>

                      <p className="text-xs sm:text-sm text-slate-700">
                        {req.description}
                      </p>

                      {/* Live Rescued / Remaining Progress Bar */}
                      <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-bold text-slate-800">
                            Rescue Progress: {req.rescueProgressPct}%
                          </span>
                          <div className="flex flex-wrap gap-3 text-[11px]">
                            <span>
                              Affected: <strong>{req.affectedPeople}</strong>
                            </span>
                            <span className="text-emerald-700">
                              Rescued: <strong>{req.rescuedCount}</strong>
                            </span>
                            <span className="text-amber-700">
                              Remaining: <strong>{req.remainingCount}</strong>
                            </span>
                            {req.injuredCount > 0 && (
                              <span className="text-orange-700">
                                Injured: <strong>{req.injuredCount}</strong>
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-600 transition-all duration-300"
                            style={{ width: `${req.rescueProgressPct}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-4 text-xs text-slate-600">
                        <span>
                          <strong>Location:</strong> {req.address}
                        </span>
                        <span>
                          <strong>Assigned Teams:</strong>{" "}
                          {req.assignedTeamNames && req.assignedTeamNames.length > 0
                            ? req.assignedTeamNames.join(", ")
                            : req.assignedTeamName || "Awaiting assignment"}
                        </span>
                      </div>

                      {req.aiAnalysis && (
                        <div className="flex items-center gap-2 flex-wrap text-xs">
                          <ClassificationMethodBadge
                            method={req.classificationMethod}
                          />
                          <span className="text-slate-500">
                            {req.aiAnalysis.explanation}
                          </span>
                        </div>
                      )}

                      {/* 9-Step Live Timeline */}
                      <div className="pt-2 overflow-x-auto">
                        <div className="grid grid-cols-9 gap-1 min-w-[560px]">
                          {CITIZEN_TIMELINE_STEPS.map((step, idx) => (
                            <div key={step.key} className="space-y-1">
                              <div
                                className={`h-1.5 rounded-full ${
                                  idx <= stepIdx
                                    ? "bg-cyan-600"
                                    : "bg-slate-200"
                                }`}
                              />
                              <p
                                className={`text-[9px] truncate ${
                                  idx <= stepIdx
                                    ? "font-semibold text-slate-800"
                                    : "text-slate-400"
                                }`}
                              >
                                {step.label}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Live Rescue Feed Toggle */}
                      <div className="pt-1">
                        <button
                          onClick={() =>
                            setExpandedId(isExpanded ? null : req.id)
                          }
                          className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
                        >
                          {isExpanded ? (
                            <>
                              Hide Live Rescue Log{" "}
                              <ChevronUp className="w-3.5 h-3.5" />
                            </>
                          ) : (
                            <>
                              View Live Rescue Log{" "}
                              <ChevronDown className="w-3.5 h-3.5" />
                            </>
                          )}
                        </button>

                        {isExpanded && detailData && (
                          <div className="mt-2 p-3 rounded-xl bg-white border border-slate-200 space-y-2 text-xs">
                            {detailData.medicalOperation && (
                              <div className="p-2 rounded-lg bg-orange-50 border border-orange-200 text-orange-900">
                                <strong>Medical Coordination:</strong>{" "}
                                {detailData.medicalOperation.medicalStatus.replace(
                                  /_/g,
                                  " "
                                )}
                                {detailData.medicalOperation.hospitalName
                                  ? ` • Hospital: ${detailData.medicalOperation.hospitalName}`
                                  : ""}
                                {detailData.medicalOperation.handoverConfirmed
                                  ? " • Handover Confirmed ✓"
                                  : ""}
                              </div>
                            )}
                            {detailData.rescueUpdates.length === 0 ? (
                              <p className="text-slate-500">
                                No field progress updates recorded yet.
                              </p>
                            ) : (
                              detailData.rescueUpdates.map((u) => (
                                <div
                                  key={u.id}
                                  className="p-2 rounded bg-slate-50 border border-slate-100 flex justify-between gap-2"
                                >
                                  <span>
                                    <strong>{u.teamName}</strong>:{" "}
                                    {u.newlyRescued > 0 &&
                                      `+${u.newlyRescued} rescued • `}
                                    {u.teamStatus.replace(/_/g, " ")}
                                    {u.notes ? ` — "${u.notes}"` : ""}
                                  </span>
                                  <span className="text-[10px] text-slate-400 shrink-0">
                                    {new Date(u.createdAt).toLocaleTimeString()}
                                  </span>
                                </div>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Request History */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
            <h2 className="text-base font-bold text-slate-900 mb-3">
              Past Emergency History ({historyRequests.length})
            </h2>
            {historyRequests.length === 0 ? (
              <p className="text-xs text-slate-500">
                Completed or closed requests will appear here.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 uppercase">
                    <tr>
                      <th className="py-2.5 px-3">ID</th>
                      <th className="py-2.5 px-3">Category</th>
                      <th className="py-2.5 px-3">Rescued</th>
                      <th className="py-2.5 px-3">Priority</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {historyRequests.map((h) => (
                      <tr key={h.id}>
                        <td className="py-2.5 px-3 font-mono font-semibold">
                          {h.emergencyCode}
                        </td>
                        <td className="py-2.5 px-3">{h.category}</td>
                        <td className="py-2.5 px-3 font-semibold text-emerald-700">
                          {h.rescuedCount} / {h.affectedPeople}
                        </td>
                        <td className="py-2.5 px-3">
                          <PriorityBadge priority={h.priority} />
                        </td>
                        <td className="py-2.5 px-3">
                          <StatusBadge status={h.status} />
                        </td>
                        <td className="py-2.5 px-3 text-slate-500">
                          {new Date(h.createdAt).toLocaleDateString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Nearby Shelters & Profile */}
        <div className="lg:col-span-4 space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Home className="w-4 h-4 text-emerald-600" />
                Nearby Safe Shelters
              </h2>
              <button
                onClick={sortSheltersByGps}
                className="text-[11px] font-semibold text-blue-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Crosshair className="w-3 h-3" /> Use GPS
              </button>
            </div>

            <div className="space-y-2.5">
              {shelters.slice(0, 5).map((s) => (
                <div
                  key={s.id}
                  className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-semibold text-slate-900">
                      {s.shelterName}
                    </p>
                    {typeof s.distanceKm === "number" && (
                      <span className="font-mono text-[11px] text-emerald-700 font-bold shrink-0">
                        {s.distanceKm} km
                      </span>
                    )}
                  </div>
                  <p className="text-slate-500">{s.address}</p>
                  <p className="text-emerald-700 font-medium">
                    Available beds: {s.availableCapacity} / {s.capacity}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <UserIcon className="w-4 h-4 text-slate-600" />
                My Profile
              </h2>
              <button
                onClick={() => navigate("/profile")}
                className="text-blue-600 font-semibold hover:underline"
              >
                Edit
              </button>
            </div>
            <p className="text-slate-700">
              <strong>Name:</strong> {user.name}
            </p>
            <p className="text-slate-700">
              <strong>Email:</strong> {user.email}
            </p>
            <p className="text-slate-700">
              <strong>Phone:</strong> {user.phone}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
