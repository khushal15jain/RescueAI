import React, { useEffect, useState, useCallback } from "react";
import { Users, MapPin, CheckCircle2, Crosshair } from "lucide-react";
import {
  apiFetch,
  type AssignmentRecord,
  type EmergencyRequest,
} from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import {
  PriorityBadge,
  StatusBadge,
  DemoBadge,
} from "@/components/ui/Badges";
import { isEmergencyClosedOrDone } from "@shared/constants";

export function VolunteerDashboard() {
  const { user, volunteerProfile, refreshAuth, lastRealtimeTick, addToast } =
    useAuth();
  const [assignments, setAssignments] = useState<AssignmentRecord[]>([]);
  const [nearbyEmergencies, setNearbyEmergencies] = useState<EmergencyRequest[]>(
    []
  );

  const [skills, setSkills] = useState(volunteerProfile?.skills || "");
  const [availability, setAvailability] = useState(
    volunteerProfile?.availability || "available"
  );
  const [location, setLocation] = useState(volunteerProfile?.location || "");
  const [locationConsent, setLocationConsent] = useState(
    volunteerProfile?.locationConsent || false
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (volunteerProfile) {
      setSkills(volunteerProfile.skills);
      setAvailability(volunteerProfile.availability);
      setLocation(volunteerProfile.location);
      setLocationConsent(volunteerProfile.locationConsent);
    }
  }, [volunteerProfile]);

  const loadData = useCallback(async () => {
    try {
      const [asgRes, emgRes] = await Promise.all([
        apiFetch<{ assignments: AssignmentRecord[] }>("/api/assignments"),
        apiFetch<{ emergencies: EmergencyRequest[] }>("/api/emergencies"),
      ]);
      setAssignments(asgRes.assignments);
      setNearbyEmergencies(
        emgRes.emergencies.filter((e) => !isEmergencyClosedOrDone(e.status))
      );
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, lastRealtimeTick]);

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch("/api/volunteers/me", {
        method: "PATCH",
        body: JSON.stringify({
          skills,
          availability,
          location,
          locationConsent,
        }),
      });
      await refreshAuth();
      addToast({ title: "Volunteer profile updated", variant: "success" });
    } catch (err: any) {
      addToast({
        title: "Update failed",
        description: err.message,
        variant: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const shareGpsLocation = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        await apiFetch("/api/volunteers/me", {
          method: "PATCH",
          body: JSON.stringify({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            locationConsent: true,
          }),
        });
        setLocationConsent(true);
        await refreshAuth();
        addToast({
          title: "GPS location shared with consent",
          variant: "success",
        });
      },
      () => {
        addToast({ title: "Location permission denied", variant: "warning" });
      }
    );
  };

  const updateAssignmentStatus = async (id: number, status: string) => {
    try {
      await apiFetch(`/api/assignments/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      await loadData();
      addToast({ title: `Activity updated to ${status}`, variant: "success" });
    } catch (err: any) {
      addToast({ title: err.message, variant: "error" });
    }
  };

  if (!user) return null;

  const activeAsg = assignments.filter(
    (a) => a.status !== "RESCUE_COMPLETED" && a.status !== "CANCELLED"
  );
  const historyAsg = assignments.filter(
    (a) => a.status === "RESCUE_COMPLETED"
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="bg-[#0B192C] text-white rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-cyan-400">
            Volunteer Coordination Portal
          </p>
          <h1 className="text-2xl font-bold mt-1">{user.name}</h1>
          <p className="text-xs text-slate-300 mt-1">
            Manage availability, location sharing consent, and assigned relief
            activities.
          </p>
        </div>

        <button
          onClick={shareGpsLocation}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-[#0B192C] font-bold text-xs cursor-pointer self-start"
        >
          <Crosshair className="w-4 h-4" />
          Update & Share My GPS
        </button>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Volunteer Profile & Availability */}
        <form
          onSubmit={saveProfile}
          className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4 self-start"
        >
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-4 h-4 text-cyan-600" />
            Volunteer Availability & Skills
          </h2>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Availability Status
            </label>
            <select
              value={availability}
              onChange={(e) => setAvailability(e.target.value as any)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value="available">Available</option>
              <option value="assigned">Assigned</option>
              <option value="offline">Offline</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Skills
            </label>
            <input
              type="text"
              value={skills}
              onChange={(e) => setSkills(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Location / Sector
            </label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={locationConsent}
              onChange={(e) => setLocationConsent(e.target.checked)}
              className="rounded"
            />
            Consent to display my coordinates on the Live Rescue Map
          </label>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 rounded-xl bg-[#0B192C] hover:bg-[#16325B] text-white text-xs font-bold cursor-pointer"
          >
            {saving ? "Saving..." : "Save Volunteer Status"}
          </button>
        </form>

        {/* Assigned Activities + Nearby Requests */}
        <div className="lg:col-span-8 space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">
              Assigned Activities ({activeAsg.length})
            </h2>
            {activeAsg.length === 0 ? (
              <p className="text-xs text-slate-500">
                No active assignments yet. Keep your status "Available" so
                administrators can assign you to nearby relief tasks.
              </p>
            ) : (
              <div className="space-y-3">
                {activeAsg.map((a) => (
                  <div
                    key={a.id}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-slate-900">
                        {a.emergency?.emergencyCode} — {a.emergency?.category}
                      </span>
                      <div className="flex gap-2">
                        {a.emergency && (
                          <PriorityBadge priority={a.emergency.priority} />
                        )}
                        <StatusBadge status={a.status} />
                      </div>
                    </div>
                    <p className="text-xs text-slate-700">
                      {a.emergency?.description}
                    </p>
                    <p className="text-xs text-slate-500">
                      Location: {a.emergency?.address} • Notes: {a.notes || "—"}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {(["DISPATCHED", "ARRIVED", "RESCUE_COMPLETED"] as const).map((st) => (
                        <button
                          key={st}
                          onClick={() => updateAssignmentStatus(a.id, st)}
                          className={`px-3 py-1 rounded-lg text-xs font-semibold border cursor-pointer ${
                            a.status === st
                              ? "bg-[#0B192C] text-white border-[#0B192C]"
                              : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
                          }`}
                        >
                          Mark {st.replace(/_/g, " ")}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-cyan-600" />
              Active Community Emergency Requests ({nearbyEmergencies.length})
            </h2>
            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {nearbyEmergencies.map((emg) => (
                <div
                  key={emg.id}
                  className="p-3.5 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold">
                        {emg.emergencyCode}
                      </span>
                      <span className="font-semibold">{emg.category}</span>
                      {emg.isDemo && <DemoBadge />}
                    </div>
                    <p className="text-slate-600 mt-1">{emg.address}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <PriorityBadge priority={emg.priority} />
                    <StatusBadge status={emg.status} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-2">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Volunteer History ({historyAsg.length})
            </h2>
            {historyAsg.length === 0 ? (
              <p className="text-xs text-slate-500">
                Completed volunteer missions will appear here.
              </p>
            ) : (
              <ul className="space-y-2 text-xs">
                {historyAsg.map((h) => (
                  <li
                    key={h.id}
                    className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex justify-between"
                  >
                    <span>
                      {h.emergency?.emergencyCode} — {h.emergency?.category}
                    </span>
                    <span className="text-emerald-700 font-semibold">
                      Completed
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
