import { useEffect, useState, useCallback } from "react";
import { Shield, MapPin, CheckCircle2, ExternalLink } from "lucide-react";
import { apiFetch, type AssignmentRecord } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { PriorityBadge, StatusBadge, DemoBadge } from "@/components/ui/Badges";

export function RescueTeamDashboard() {
  const { user, rescueTeamProfile, refreshAuth, lastRealtimeTick, addToast } =
    useAuth();
  const [assignments, setAssignments] = useState<AssignmentRecord[]>([]);
  const [availability, setAvailability] = useState(
    rescueTeamProfile?.availability || "available"
  );

  useEffect(() => {
    if (rescueTeamProfile) {
      setAvailability(rescueTeamProfile.availability);
    }
  }, [rescueTeamProfile]);

  const loadData = useCallback(async () => {
    try {
      const res = await apiFetch<{ assignments: AssignmentRecord[] }>(
        "/api/assignments"
      );
      setAssignments(res.assignments);
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, lastRealtimeTick]);

  const changeTeamAvailability = async (next: string) => {
    if (!rescueTeamProfile) return;
    try {
      await apiFetch(
        `/api/rescue-teams/${rescueTeamProfile.id}/availability`,
        {
          method: "PATCH",
          body: JSON.stringify({ availability: next }),
        }
      );
      setAvailability(next as any);
      await refreshAuth();
      addToast({
        title: `Team status set to ${next}`,
        variant: "success",
      });
    } catch (err: any) {
      addToast({ title: err.message, variant: "error" });
    }
  };

  const updateAssignmentStatus = async (id: number, status: string) => {
    try {
      await apiFetch(`/api/assignments/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      await loadData();
      await refreshAuth();
      addToast({
        title: `Mission updated to ${status}`,
        variant: "success",
      });
    } catch (err: any) {
      addToast({ title: err.message, variant: "error" });
    }
  };

  if (!user) return null;

  const activeMissions = assignments.filter((a) => a.status !== "Completed");
  const completedMissions = assignments.filter(
    (a) => a.status === "Completed"
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="bg-[#0B192C] text-white rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-wider text-cyan-400">
            Rescue Team Operations Center
          </p>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Shield className="w-6 h-6 text-cyan-400" />
            {rescueTeamProfile?.teamName || user.name}
          </h1>
          <p className="text-xs text-slate-300">
            Leader: {rescueTeamProfile?.leaderName || user.name} • Capacity:{" "}
            {rescueTeamProfile?.capacity ?? 10} • Skills:{" "}
            {rescueTeamProfile?.skills || "General Rescue"}
          </p>
        </div>

        <div className="flex items-center gap-2 bg-slate-900/70 p-1.5 rounded-xl border border-slate-700 self-start">
          {(["available", "deployed", "unavailable"] as const).map((st) => (
            <button
              key={st}
              onClick={() => changeTeamAvailability(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase transition-colors cursor-pointer ${
                availability === st
                  ? st === "available"
                    ? "bg-emerald-500 text-white"
                    : st === "deployed"
                      ? "bg-blue-600 text-white"
                      : "bg-slate-600 text-white"
                  : "text-slate-300 hover:bg-white/10"
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Active Assigned Emergencies */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
        <h2 className="text-lg font-bold text-slate-900">
          Assigned Rescue Missions ({activeMissions.length})
        </h2>

        {activeMissions.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">
            No active missions assigned right now.
          </p>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {activeMissions.map((m) => (
              <div
                key={m.id}
                className="p-5 rounded-2xl border border-slate-200 bg-slate-50 space-y-3"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#0B192C] text-white">
                      {m.emergency?.emergencyCode}
                    </span>
                    <span className="font-bold text-sm text-slate-900">
                      {m.emergency?.category}
                    </span>
                    {m.emergency?.isDemo && <DemoBadge />}
                  </div>
                  <div className="flex gap-1.5">
                    {m.emergency && (
                      <PriorityBadge priority={m.emergency.priority} />
                    )}
                    <StatusBadge status={m.status} />
                  </div>
                </div>

                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  {m.emergency?.description}
                </p>

                <div className="p-3 rounded-xl bg-white border border-slate-200 text-xs space-y-1 text-slate-600">
                  <p className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-cyan-600" />
                    <strong>Address:</strong> {m.emergency?.address}
                  </p>
                  {m.emergency && (
                    <p className="font-mono text-[11px] flex items-center justify-between">
                      <span>
                        GPS: {m.emergency.latitude.toFixed(5)},{" "}
                        {m.emergency.longitude.toFixed(5)}
                      </span>
                      <a
                        href={`https://www.openstreetmap.org/?mlat=${m.emergency.latitude}&mlon=${m.emergency.longitude}#map=16/${m.emergency.latitude}/${m.emergency.longitude}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-blue-600 hover:underline inline-flex items-center gap-1 font-sans font-semibold"
                      >
                        Open OSM <ExternalLink className="w-3 h-3" />
                      </a>
                    </p>
                  )}
                  <p>
                    <strong>Affected People:</strong>{" "}
                    {m.emergency?.affectedPeople} • <strong>Contact:</strong>{" "}
                    {m.emergency?.contactInfo}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  {["En Route", "On Site", "Completed"].map((st) => (
                    <button
                      key={st}
                      onClick={() => updateAssignmentStatus(m.id, st)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                        m.status === st
                          ? "bg-cyan-600 text-white border-cyan-600"
                          : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Completed Missions */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-3">
        <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 text-emerald-600" />
          Completed Assignments ({completedMissions.length})
        </h2>
        {completedMissions.length === 0 ? (
          <p className="text-xs text-slate-500">
            Completed rescue operations will appear here.
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {completedMissions.map((c) => (
              <div
                key={c.id}
                className="py-3 flex items-center justify-between text-xs"
              >
                <div>
                  <span className="font-mono font-bold mr-2">
                    {c.emergency?.emergencyCode}
                  </span>
                  <span className="font-semibold">{c.emergency?.category}</span>{" "}
                  — {c.emergency?.address}
                </div>
                <StatusBadge status="Resolved" />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
