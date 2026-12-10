import React, { useEffect, useState, useCallback } from "react";
import {
  Shield,
  MapPin,
  CheckCircle2,
  ExternalLink,
  Crosshair,
  Send,
  History,
  Activity,
} from "lucide-react";
import { apiFetch, type AssignmentRecord } from "@/lib/api";
import { TEAM_OPERATIONAL_STATUSES } from "@shared/constants";
import { useAuth } from "@/context/AuthContext";
import { PriorityBadge, StatusBadge, DemoBadge } from "@/components/ui/Badges";

interface ProgressDraft {
  newlyRescued: string;
  newlyInjured: string;
  newlyMissing: string;
  teamStatus: string;
  notes: string;
  latitude: string;
  longitude: string;
  idempotencyKey: string;
}

function newIdempotencyKey() {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `upd-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function RescueTeamDashboard() {
  const {
    user,
    rescueTeamProfile,
    refreshAuth,
    lastRealtimeTick,
    subscribeEmergency,
    unsubscribeEmergency,
    addToast,
  } = useAuth();
  const [assignments, setAssignments] = useState<AssignmentRecord[]>([]);
  const [availability, setAvailability] = useState(
    rescueTeamProfile?.availability || "available"
  );
  const [drafts, setDrafts] = useState<Record<number, ProgressDraft>>({});
  const [submittingId, setSubmittingId] = useState<number | null>(null);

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

  // Subscribe to WebSocket rooms for assigned emergencies
  useEffect(() => {
    const ids = Array.from(
      new Set(assignments.map((a) => a.emergencyId).filter(Boolean))
    );
    for (const id of ids) subscribeEmergency(id);
    return () => {
      for (const id of ids) unsubscribeEmergency(id);
    };
  }, [assignments, subscribeEmergency, unsubscribeEmergency]);

  const getDraft = (a: AssignmentRecord): ProgressDraft => {
    return (
      drafts[a.id] || {
        newlyRescued: "0",
        newlyInjured: "0",
        newlyMissing: "0",
        teamStatus: a.status || "RESCUE_IN_PROGRESS",
        notes: "",
        latitude: rescueTeamProfile?.latitude
          ? String(rescueTeamProfile.latitude)
          : "",
        longitude: rescueTeamProfile?.longitude
          ? String(rescueTeamProfile.longitude)
          : "",
        idempotencyKey: newIdempotencyKey(),
      }
    );
  };

  const updateDraft = (a: AssignmentRecord, patch: Partial<ProgressDraft>) => {
    setDrafts((prev) => ({
      ...prev,
      [a.id]: { ...getDraft(a), ...patch },
    }));
  };

  const captureGpsForDraft = (a: AssignmentRecord) => {
    if (!navigator.geolocation) {
      addToast({
        title: "Geolocation unsupported by browser",
        variant: "warning",
      });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        updateDraft(a, {
          latitude: pos.coords.latitude.toFixed(6),
          longitude: pos.coords.longitude.toFixed(6),
        });
        addToast({
          title: "Current GPS captured",
          description: `${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`,
          variant: "success",
        });
      },
      () => {
        addToast({
          title: "GPS permission denied",
          description: "Enter GPS coordinates manually or leave blank.",
          variant: "warning",
        });
      }
    );
  };

  const shareTeamLocationNow = () => {
    if (!rescueTeamProfile || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await apiFetch(
            `/api/rescue-teams/${rescueTeamProfile.id}/location`,
            {
              method: "PATCH",
              body: JSON.stringify({
                latitude: pos.coords.latitude,
                longitude: pos.coords.longitude,
              }),
            }
          );
          await refreshAuth();
          addToast({
            title: "Team GPS location broadcast",
            variant: "success",
          });
        } catch (err: any) {
          addToast({ title: err.message, variant: "error" });
        }
      },
      () => {
        addToast({ title: "Location permission denied", variant: "warning" });
      }
    );
  };

  const changeTeamAvailability = async (next: string) => {
    if (!rescueTeamProfile) return;
    try {
      await apiFetch(
        `/api/rescue-teams/${rescueTeamProfile.id}/availability`,
        {
          method: "PATCH",
          body: JSON.stringify({
            availability: next,
            operationalStatus:
              next === "available"
                ? "AVAILABLE"
                : rescueTeamProfile.operationalStatus,
          }),
        }
      );
      setAvailability(next as any);
      await refreshAuth();
      addToast({
        title: `Team availability set to ${next}`,
        variant: "success",
      });
    } catch (err: any) {
      addToast({ title: err.message, variant: "error" });
    }
  };

  const submitProgress = async (
    e: React.FormEvent,
    a: AssignmentRecord
  ) => {
    e.preventDefault();
    if (!a.emergency) return;
    const d = getDraft(a);
    setSubmittingId(a.id);

    try {
      const payload: Record<string, unknown> = {
        assignmentId: a.id,
        newlyRescued: Number(d.newlyRescued) || 0,
        newlyInjured: Number(d.newlyInjured) || 0,
        newlyMissing: Number(d.newlyMissing) || 0,
        teamStatus: d.teamStatus,
        notes: d.notes,
        idempotencyKey: d.idempotencyKey,
      };
      if (d.latitude && d.longitude) {
        payload.latitude = Number(d.latitude);
        payload.longitude = Number(d.longitude);
      }

      const res = await apiFetch<{
        duplicate?: boolean;
        emergency: any;
      }>(`/api/emergencies/${a.emergency.id}/rescue-updates`, {
        method: "POST",
        body: JSON.stringify(payload),
      });

      addToast({
        title: res.duplicate
          ? "Duplicate update prevented"
          : `Rescue progress saved (${res.emergency.rescueProgressPct}%)`,
        description: `Rescued: ${res.emergency.rescuedCount} • Remaining: ${res.emergency.remainingCount}`,
        variant: "success",
      });

      setDrafts((prev) => ({
        ...prev,
        [a.id]: {
          ...d,
          newlyRescued: "0",
          newlyInjured: "0",
          newlyMissing: "0",
          notes: "",
          idempotencyKey: newIdempotencyKey(),
        },
      }));

      await loadData();
      await refreshAuth();
    } catch (err: any) {
      addToast({
        title: "Update rejected",
        description: err.message || "Failed to update rescue progress.",
        variant: "error",
      });
    } finally {
      setSubmittingId(null);
    }
  };

  if (!user) return null;

  const activeMissions = assignments.filter(
    (a) =>
      a.status !== "RESCUE_COMPLETED" &&
      a.status !== "RETURNING" &&
      a.status !== "CANCELLED"
  );
  const completedMissions = assignments.filter(
    (a) => a.status === "RESCUE_COMPLETED" || a.status === "RETURNING"
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="bg-[#0B192C] text-white rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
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
            {rescueTeamProfile?.capacity ?? 10} • Operational Status:{" "}
            <strong className="text-cyan-300">
              {rescueTeamProfile?.operationalStatus || "AVAILABLE"}
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 self-start">
          <button
            onClick={shareTeamLocationNow}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-[#0B192C] text-xs font-bold cursor-pointer"
          >
            <Crosshair className="w-3.5 h-3.5" />
            Update Team GPS
          </button>

          <div className="flex items-center gap-1.5 bg-slate-900/70 p-1.5 rounded-xl border border-slate-700">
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
      </div>

      {/* RESCUE OPERATION CONTROL */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-2 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-slate-900 flex items-center gap-2">
              <Activity className="w-5 h-5 text-cyan-600" />
              RESCUE OPERATION CONTROL
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Report newly rescued, injured, and missing counts incrementally.
              All counts are validated and aggregated across assigned teams.
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-bold">
            Active Missions: {activeMissions.length}
          </span>
        </div>

        {activeMissions.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">
            No active missions assigned right now.
          </p>
        ) : (
          <div className="space-y-6">
            {activeMissions.map((m) => {
              const emg = m.emergency;
              if (!emg) return null;
              const draft = getDraft(m);

              return (
                <div
                  key={m.id}
                  className="rounded-2xl border border-slate-200 bg-slate-50 p-5 space-y-5"
                >
                  {/* Top Summary */}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold px-2.5 py-1 rounded bg-[#0B192C] text-white">
                          {emg.emergencyCode}
                        </span>
                        <span className="font-bold text-base text-slate-900">
                          {emg.category}
                        </span>
                        {emg.isDemo && <DemoBadge />}
                      </div>
                      <p className="text-xs text-slate-600 mt-1.5 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
                        <span>{emg.address}</span>
                        <a
                          href={`https://www.openstreetmap.org/?mlat=${emg.latitude}&mlon=${emg.longitude}#map=16/${emg.latitude}/${emg.longitude}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-blue-600 hover:underline inline-flex items-center gap-0.5 font-semibold ml-1"
                        >
                          OSM <ExternalLink className="w-3 h-3" />
                        </a>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <PriorityBadge priority={emg.priority} />
                      <StatusBadge status={emg.status} />
                      <StatusBadge status={m.status} />
                    </div>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-700 bg-white p-3 rounded-xl border border-slate-200">
                    {emg.description}
                  </p>

                  {/* Rescue Progress Metrics */}
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center">
                      <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                        <p className="text-[10px] uppercase text-slate-500 font-semibold">
                          Total Affected
                        </p>
                        <p className="text-lg font-extrabold text-slate-900">
                          {emg.affectedPeople}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                        <p className="text-[10px] uppercase text-emerald-700 font-semibold">
                          Total Rescued
                        </p>
                        <p className="text-lg font-extrabold text-emerald-700">
                          {emg.rescuedCount}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
                        <p className="text-[10px] uppercase text-amber-800 font-semibold">
                          Remaining
                        </p>
                        <p className="text-lg font-extrabold text-amber-800">
                          {emg.remainingCount}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-xl bg-orange-50 border border-orange-200">
                        <p className="text-[10px] uppercase text-orange-700 font-semibold">
                          Injured
                        </p>
                        <p className="text-lg font-extrabold text-orange-700">
                          {emg.injuredCount}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200">
                        <p className="text-[10px] uppercase text-rose-700 font-semibold">
                          Missing
                        </p>
                        <p className="text-lg font-extrabold text-rose-700">
                          {emg.missingCount}
                        </p>
                      </div>
                    </div>

                    <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700">
                          Rescue Progress ({emg.rescueProgressPct}%)
                        </span>
                        <span className="text-[11px] text-slate-500">
                          Team: {m.team?.teamName || "Assigned Unit"} • Updated:{" "}
                          {new Date(emg.updatedAt).toLocaleString()}
                        </span>
                      </div>
                      <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-600 transition-all duration-300"
                          style={{ width: `${emg.rescueProgressPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* UPDATE RESCUE PROGRESS Form */}
                  <form
                    onSubmit={(e) => submitProgress(e, m)}
                    className="bg-white rounded-xl border border-slate-200 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                        UPDATE RESCUE PROGRESS
                      </h3>
                      <button
                        type="button"
                        onClick={() => captureGpsForDraft(m)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
                      >
                        <Crosshair className="w-3.5 h-3.5" /> Capture Current
                        GPS
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Newly Rescued (+)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={emg.remainingCount + 100}
                          value={draft.newlyRescued}
                          onChange={(e) =>
                            updateDraft(m, { newlyRescued: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Newly Injured (+)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={draft.newlyInjured}
                          onChange={(e) =>
                            updateDraft(m, { newlyInjured: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Newly Missing (+)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={draft.newlyMissing}
                          onChange={(e) =>
                            updateDraft(m, { newlyMissing: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Team Operational Status
                        </label>
                        <select
                          value={draft.teamStatus}
                          onChange={(e) =>
                            updateDraft(m, { teamStatus: e.target.value })
                          }
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
                        >
                          {TEAM_OPERATIONAL_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st.replace(/_/g, " ")}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Rescue Notes
                        </label>
                        <input
                          type="text"
                          value={draft.notes}
                          onChange={(e) =>
                            updateDraft(m, { notes: e.target.value })
                          }
                          placeholder="e.g., Evacuated 4 residents by boat to Krishna relief camp"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            GPS Lat
                          </label>
                          <input
                            type="number"
                            step="any"
                            value={draft.latitude}
                            onChange={(e) =>
                              updateDraft(m, { latitude: e.target.value })
                            }
                            placeholder="Optional"
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            GPS Lng
                          </label>
                          <input
                            type="number"
                            step="any"
                            value={draft.longitude}
                            onChange={(e) =>
                              updateDraft(m, { longitude: e.target.value })
                            }
                            placeholder="Optional"
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={submittingId === m.id}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B192C] hover:bg-[#16325B] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5 text-cyan-400" />
                        {submittingId === m.id
                          ? "Submitting Update..."
                          : "Submit Rescue Progress"}
                      </button>
                    </div>
                  </form>

                  {/* Immutable Update History */}
                  {m.rescueUpdates && m.rescueUpdates.length > 0 && (
                    <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
                      <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <History className="w-3.5 h-3.5 text-slate-500" />
                        Rescue Update History ({m.rescueUpdates.length})
                      </p>
                      <div className="space-y-1.5 max-h-40 overflow-y-auto text-xs">
                        {m.rescueUpdates.map((u) => (
                          <div
                            key={u.id}
                            className="p-2 rounded-lg bg-slate-50 border border-slate-100 flex flex-wrap justify-between gap-2"
                          >
                            <span>
                              <strong>+{u.newlyRescued} rescued</strong>
                              {u.newlyInjured > 0 &&
                                `, +${u.newlyInjured} injured`}
                              {u.newlyMissing > 0 &&
                                `, +${u.newlyMissing} missing`}{" "}
                              • {u.teamStatus.replace(/_/g, " ")}
                              {u.notes ? ` — "${u.notes}"` : ""}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {new Date(u.createdAt).toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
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
                className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div>
                  <span className="font-mono font-bold mr-2">
                    {c.emergency?.emergencyCode}
                  </span>
                  <span className="font-semibold">{c.emergency?.category}</span>{" "}
                  — {c.emergency?.address} (Team Rescued:{" "}
                  {c.rescuedByTeam})
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={c.status} />
                  {c.status === "RESCUE_COMPLETED" && (
                    <button
                      onClick={async () => {
                        await apiFetch(`/api/assignments/${c.id}/status`, {
                          method: "PATCH",
                          body: JSON.stringify({ status: "RETURNING" }),
                        });
                        await loadData();
                        await refreshAuth();
                      }}
                      className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                    >
                      Mark Returning
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
