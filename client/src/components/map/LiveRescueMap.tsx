import { useEffect, useRef, useState, useCallback } from "react";
import L from "leaflet";
import {
  Crosshair,
  RefreshCw,
  Layers,
  ZoomIn,
  ZoomOut,
  Users,
  MapPin,
  Shield,
  Home,
  Package,
  X,
} from "lucide-react";
import {
  apiFetch,
  type EmergencyRequest,
  type RescueTeam,
  type Shelter,
  type VolunteerProfile,
  type ResourceItem,
} from "@/lib/api";
import {
  EMERGENCY_CATEGORIES,
  EMERGENCY_STATUSES,
  PRIORITY_LEVELS,
  isEmergencyClosedOrDone,
} from "@shared/constants";
import { useAuth } from "@/context/AuthContext";
import {
  PriorityBadge,
  StatusBadge,
  DemoBadge,
  ClassificationMethodBadge,
} from "@/components/ui/Badges";

interface MapPayload {
  emergencies: EmergencyRequest[];
  rescueTeams: RescueTeam[];
  volunteers: VolunteerProfile[];
  shelters: Shelter[];
  resources: ResourceItem[];
}

function getPriorityColor(priority: string) {
  switch (priority) {
    case "Critical":
      return "#DC2626";
    case "High":
      return "#EA580C";
    case "Medium":
      return "#CA8A04";
    case "Low":
      return "#16A34A";
    default:
      return "#64748B";
  }
}

function createPinIcon(
  color: string,
  label: string,
  shape: "circle" | "square" = "circle"
) {
  const radius = shape === "circle" ? "50%" : "6px";
  return L.divIcon({
    className: "rg-custom-marker",
    html: `<div style="
      width: 28px;
      height: 28px;
      background: ${color};
      border: 2.5px solid #ffffff;
      border-radius: ${radius};
      box-shadow: 0 3px 10px rgba(15,23,42,0.35);
      display: flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
      font-weight: 700;
      font-size: 11px;
    ">${label}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
  });
}

function escapeHtml(str: string) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function LiveRescueMap({
  heightClass = "h-[560px]",
  onSelectEmergency,
}: {
  heightClass?: string;
  onSelectEmergency?: (emg: EmergencyRequest) => void;
}) {
  const { lastRealtimeTick, addToast } = useAuth();
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const markersRef = useRef<Map<string, L.Marker>>(new Map());
  const userMarkerRef = useRef<L.CircleMarker | null>(null);

  const [data, setData] = useState<MapPayload>({
    emergencies: [],
    rescueTeams: [],
    volunteers: [],
    shelters: [],
    resources: [],
  });
  const [loading, setLoading] = useState(true);
  const [selectedEmergencyId, setSelectedEmergencyId] = useState<number | null>(
    null
  );

  // Filters
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [priorityFilter, setPriorityFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [activeOnly, setActiveOnly] = useState(false);
  const [showDemo, setShowDemo] = useState(true);
  const [layers, setLayers] = useState({
    emergencies: true,
    teams: true,
    volunteers: true,
    shelters: true,
    resources: true,
  });

  const loadMapData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiFetch<MapPayload>("/api/map/data");
      setData(res);
    } catch (err) {
      console.error("Failed to fetch map data", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMapData();
  }, [loadMapData, lastRealtimeTick]);

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [16.5062, 80.648],
      zoom: 12,
      zoomControl: false,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      markersRef.current.clear();
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Reconcile markers in place (never wiping & refreshing entire map on live updates)
  useEffect(() => {
    const group = layerGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;

    const activeKeys = new Set<string>();

    const upsertMarker = (
      key: string,
      lat: number,
      lng: number,
      icon: L.DivIcon,
      popupHtml: string,
      onClick?: () => void
    ) => {
      activeKeys.add(key);
      const existing = markersRef.current.get(key);
      if (existing) {
        existing.setLatLng([lat, lng]);
        existing.setIcon(icon);
        existing.setPopupContent(popupHtml);
        return;
      }
      const marker = L.marker([lat, lng], { icon }).bindPopup(popupHtml);
      if (onClick) {
        marker.on("click", onClick);
      }
      marker.addTo(group);
      markersRef.current.set(key, marker);
    };

    // 1. Emergencies
    if (layers.emergencies) {
      const filteredEmg = data.emergencies.filter((e) => {
        if (!showDemo && e.isDemo) return false;
        if (activeOnly && isEmergencyClosedOrDone(e.status)) return false;
        if (categoryFilter !== "All" && e.category !== categoryFilter)
          return false;
        if (priorityFilter !== "All" && e.priority !== priorityFilter)
          return false;
        if (statusFilter !== "All" && e.status !== statusFilter) return false;
        return true;
      });

      for (const e of filteredEmg) {
        const color = getPriorityColor(e.priority);
        const teamsLabel =
          e.assignedTeamNames && e.assignedTeamNames.length > 0
            ? e.assignedTeamNames.join(", ")
            : e.assignedTeamName || "Unassigned";

        const popupHtml = `
          <div style="min-width:235px;font-size:12px;line-height:1.45;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
              <strong style="font-family:monospace;color:#0F172A;">${escapeHtml(e.emergencyCode)}</strong>
              <span style="padding:1px 6px;border-radius:999px;font-size:10px;font-weight:700;background:${color};color:white;">${escapeHtml(e.priority)}</span>
            </div>
            <div style="font-weight:600;color:#1E293B;margin-bottom:4px;">${escapeHtml(e.category)} • ${escapeHtml(e.status.replace(/_/g, " "))}</div>
            <div style="color:#475569;margin-bottom:6px;">${escapeHtml(e.description.slice(0, 110))}${e.description.length > 110 ? "..." : ""}</div>
            <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px;padding:6px;margin-bottom:6px;">
              <div><strong>Affected:</strong> ${e.affectedPeople} • <strong>Rescued:</strong> <span style="color:#047857;font-weight:700;">${e.rescuedCount}</span> • <strong>Remaining:</strong> <span style="color:#B45309;font-weight:700;">${e.remainingCount}</span></div>
              <div><strong>Progress:</strong> ${e.rescueProgressPct}%</div>
            </div>
            <div style="color:#334155;"><strong>Location:</strong> ${escapeHtml(e.address)}</div>
            <div style="color:#334155;"><strong>Team(s):</strong> ${escapeHtml(teamsLabel)}</div>
          </div>
        `;

        upsertMarker(
          `emg-${e.id}`,
          e.latitude,
          e.longitude,
          createPinIcon(color, "!", "circle"),
          popupHtml,
          () => {
            setSelectedEmergencyId(e.id);
            onSelectEmergency?.(e);
          }
        );
      }
    }

    // 2. Rescue Teams
    if (layers.teams) {
      for (const t of data.rescueTeams) {
        if (!showDemo && t.isDemo) continue;
        const lastGps = t.lastGpsUpdate
          ? new Date(t.lastGpsUpdate).toLocaleTimeString()
          : "Static base";
        const popupHtml = `
          <div style="font-size:12px;min-width:200px;">
            <strong style="color:#1D4ED8;">Rescue Team: ${escapeHtml(t.teamName)}</strong><br/>
            <span>Leader: ${escapeHtml(t.leaderName)}</span><br/>
            <span>Status: <strong>${escapeHtml(t.operationalStatus.replace(/_/g, " "))}</strong> • Cap: ${t.capacity}</span><br/>
            ${t.assignedEmergencyCode ? `<span>Mission: <strong>${escapeHtml(t.assignedEmergencyCode)}</strong> (${t.assignedEmergencyProgressPct ?? 0}%)</span><br/>` : ""}
            <span>Last GPS: ${escapeHtml(lastGps)}</span><br/>
            <span>Skills: ${escapeHtml(t.skills)}</span>
          </div>
        `;
        upsertMarker(
          `team-${t.id}`,
          t.latitude,
          t.longitude,
          createPinIcon("#2563EB", "R", "square"),
          popupHtml
        );
      }
    }

    // 3. Consented Volunteers
    if (layers.volunteers) {
      for (const v of data.volunteers) {
        if (!showDemo && v.isDemo) continue;
        if (v.latitude === null || v.longitude === null) continue;
        const popupHtml = `
          <div style="font-size:12px;">
            <strong style="color:#0E7490;">Volunteer: ${escapeHtml(v.name || "Volunteer")}</strong><br/>
            <span>Status: ${escapeHtml(v.availability)}</span><br/>
            <span>Skills: ${escapeHtml(v.skills)}</span><br/>
            <span style="color:#64748B;">Location shared with consent</span>
          </div>
        `;
        upsertMarker(
          `vol-${v.id}`,
          v.latitude,
          v.longitude,
          createPinIcon("#0891B2", "V", "circle"),
          popupHtml
        );
      }
    }

    // 4. Shelters
    if (layers.shelters) {
      for (const s of data.shelters) {
        if (!showDemo && s.isDemo) continue;
        const popupHtml = `
          <div style="font-size:12px;">
            <strong style="color:#047857;">Shelter: ${escapeHtml(s.shelterName)}</strong><br/>
            <span>${escapeHtml(s.address)}</span><br/>
            <span>Available Capacity: <strong>${s.availableCapacity} / ${s.capacity}</strong></span>
          </div>
        `;
        upsertMarker(
          `shelter-${s.id}`,
          s.latitude,
          s.longitude,
          createPinIcon("#059669", "S", "square"),
          popupHtml
        );
      }
    }

    // 5. Resources
    if (layers.resources) {
      for (const r of data.resources) {
        if (!showDemo && r.isDemo) continue;
        if (r.latitude === null || r.longitude === null) continue;
        const popupHtml = `
          <div style="font-size:12px;">
            <strong style="color:#6D28D9;">Resource: ${escapeHtml(r.resourceName)}</strong><br/>
            <span>Type: ${escapeHtml(r.resourceType)} • Qty: ${r.quantity}</span><br/>
            <span>Status: ${escapeHtml(r.availability)} (${escapeHtml(r.location)})</span>
          </div>
        `;
        upsertMarker(
          `res-${r.id}`,
          r.latitude,
          r.longitude,
          createPinIcon("#7C3AED", "P", "square"),
          popupHtml
        );
      }
    }

    // Remove stale markers that are no longer visible/active
    for (const [key, marker] of markersRef.current.entries()) {
      if (!activeKeys.has(key)) {
        group.removeLayer(marker);
        markersRef.current.delete(key);
      }
    }
  }, [
    data,
    layers,
    categoryFilter,
    priorityFilter,
    statusFilter,
    activeOnly,
    showDemo,
    onSelectEmergency,
  ]);

  const selectedEmergency =
    selectedEmergencyId !== null
      ? data.emergencies.find((e) => e.id === selectedEmergencyId) || null
      : null;

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      addToast({
        title: "Geolocation unavailable",
        description: "Your browser does not support GPS location.",
        variant: "warning",
      });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        const map = mapRef.current;
        if (map) {
          map.setView([latitude, longitude], 14);
          if (userMarkerRef.current) {
            userMarkerRef.current.remove();
          }
          userMarkerRef.current = L.circleMarker([latitude, longitude], {
            radius: 9,
            color: "#0284C7",
            fillColor: "#38BDF8",
            fillOpacity: 0.9,
            weight: 3,
          })
            .bindPopup("<strong>Your Current Location</strong>")
            .addTo(map)
            .openPopup();
        }
      },
      () => {
        addToast({
          title: "Location permission denied",
          description:
            "Allow location permission in your browser to center on your position.",
          variant: "warning",
        });
      }
    );
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      {/* Filter Bar */}
      <div className="p-3 sm:p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2.5 justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="text-xs sm:text-sm bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 font-medium text-slate-700"
          >
            <option value="All">All Categories</option>
            {EMERGENCY_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="text-xs sm:text-sm bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 font-medium text-slate-700"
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
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-xs sm:text-sm bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 font-medium text-slate-700"
          >
            <option value="All">All Statuses</option>
            {EMERGENCY_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.replace(/_/g, " ")}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={activeOnly}
              onChange={(e) => setActiveOnly(e.target.checked)}
              className="rounded text-blue-600"
            />
            Active Only
          </label>

          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={showDemo}
              onChange={(e) => setShowDemo(e.target.checked)}
              className="rounded text-blue-600"
            />
            Demo Data
          </label>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleLocateMe}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-xs font-semibold text-slate-700"
          >
            <Crosshair className="w-3.5 h-3.5 text-cyan-600" />
            My Location
          </button>
          <button
            onClick={loadMapData}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B192C] hover:bg-[#16325B] text-white text-xs font-semibold"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`}
            />
            Refresh
          </button>
        </div>
      </div>

      {/* Layer Toggles */}
      <div className="px-4 py-2 bg-white border-b border-slate-100 flex flex-wrap items-center gap-4 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
          <Layers className="w-3.5 h-3.5" /> Layers:
        </span>
        {(
          [
            ["emergencies", "Emergencies"],
            ["teams", "Rescue Teams"],
            ["volunteers", "Consented Volunteers"],
            ["shelters", "Shelters"],
            ["resources", "Resources"],
          ] as const
        ).map(([key, label]) => (
          <label
            key={key}
            className="inline-flex items-center gap-1.5 cursor-pointer"
          >
            <input
              type="checkbox"
              checked={layers[key]}
              onChange={(e) =>
                setLayers((prev) => ({ ...prev, [key]: e.target.checked }))
              }
              className="rounded"
            />
            {label}
          </label>
        ))}
      </div>

      {/* Map + Side Detail Drawer */}
      <div className="relative">
        <div ref={mapContainerRef} className={`w-full ${heightClass}`} />

        {/* Zoom Controls */}
        <div className="absolute top-3 right-3 z-[400] flex flex-col gap-1.5">
          <button
            onClick={() => mapRef.current?.zoomIn()}
            className="w-9 h-9 bg-white rounded-lg shadow border border-slate-200 flex items-center justify-center hover:bg-slate-50 text-slate-700"
            title="Zoom in"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            onClick={() => mapRef.current?.zoomOut()}
            className="w-9 h-9 bg-white rounded-lg shadow border border-slate-200 flex items-center justify-center hover:bg-slate-50 text-slate-700"
            title="Zoom out"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
        </div>

        {/* Map Legend */}
        <div className="absolute bottom-3 left-3 z-[400] bg-white/95 backdrop-blur rounded-xl border border-slate-200 shadow-md p-2.5 text-[11px] space-y-1.5 max-w-[230px]">
          <p className="font-bold text-slate-800 uppercase tracking-wider text-[10px]">
            Map Legend
          </p>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-red-600" /> Critical
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-orange-600" /> High
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-600" /> Medium
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" /> Low
            </span>
          </div>
          <div className="pt-1 border-t border-slate-100 grid grid-cols-2 gap-x-2 gap-y-1">
            <span className="flex items-center gap-1 text-blue-700 font-medium">
              <Shield className="w-3 h-3" /> Team (R)
            </span>
            <span className="flex items-center gap-1 text-emerald-700 font-medium">
              <Home className="w-3 h-3" /> Shelter (S)
            </span>
            <span className="flex items-center gap-1 text-cyan-700 font-medium">
              <Users className="w-3 h-3" /> Volunteer (V)
            </span>
            <span className="flex items-center gap-1 text-violet-700 font-medium">
              <Package className="w-3 h-3" /> Resource (P)
            </span>
          </div>
        </div>

        {/* Selected Emergency Quick Drawer */}
        {selectedEmergency && (
          <div className="absolute top-3 left-3 z-[401] w-80 max-w-[calc(100%-24px)] bg-white rounded-xl shadow-xl border border-slate-200 p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-bold text-slate-800">
                    {selectedEmergency.emergencyCode}
                  </span>
                  {selectedEmergency.isDemo && <DemoBadge />}
                </div>
                <h4 className="text-sm font-bold text-slate-900 mt-1">
                  {selectedEmergency.category}
                </h4>
              </div>
              <button
                onClick={() => setSelectedEmergencyId(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 mt-2">
              <PriorityBadge priority={selectedEmergency.priority} />
              <StatusBadge status={selectedEmergency.status} />
            </div>

            <p className="text-xs text-slate-700 mt-2.5 leading-relaxed">
              {selectedEmergency.description}
            </p>

            {/* Rescue Progress in Drawer */}
            <div className="mt-2.5 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] space-y-1.5">
              <div className="flex justify-between">
                <span>
                  Affected: <strong>{selectedEmergency.affectedPeople}</strong>
                </span>
                <span className="text-emerald-700">
                  Rescued: <strong>{selectedEmergency.rescuedCount}</strong>
                </span>
                <span className="text-amber-700">
                  Remaining: <strong>{selectedEmergency.remainingCount}</strong>
                </span>
              </div>
              <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-600"
                  style={{ width: `${selectedEmergency.rescueProgressPct}%` }}
                />
              </div>
            </div>

            <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-1 text-xs text-slate-600">
              <p className="flex items-start gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                <span>
                  {selectedEmergency.address} (
                  {selectedEmergency.latitude.toFixed(4)},{" "}
                  {selectedEmergency.longitude.toFixed(4)})
                </span>
              </p>
              <p className="flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-slate-400" />
                <span>
                  <strong>Team(s):</strong>{" "}
                  {selectedEmergency.assignedTeamNames?.length
                    ? selectedEmergency.assignedTeamNames.join(", ")
                    : selectedEmergency.assignedTeamName ||
                      "Pending Assignment"}
                </span>
              </p>
              <div className="pt-1">
                <ClassificationMethodBadge
                  method={selectedEmergency.classificationMethod}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
