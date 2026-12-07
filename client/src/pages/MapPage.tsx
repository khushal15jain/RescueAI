import { MapPin, ShieldAlert } from "lucide-react";
import { LiveRescueMap } from "@/components/map/LiveRescueMap";
import { useRouter } from "@/lib/router";

export function MapPage() {
  const { navigate } = useRouter();

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <MapPin className="w-6 h-6 text-cyan-600" />
            Interactive Live Rescue Map
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Real-time OpenStreetMap view of reported emergencies, rescue units,
            shelters, resources, and consented volunteers.
          </p>
        </div>

        <button
          onClick={() => navigate("/sos")}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-bold shadow-sm cursor-pointer self-start"
        >
          <ShieldAlert className="w-4 h-4" />
          Report Emergency SOS
        </button>
      </div>

      <LiveRescueMap heightClass="h-[620px]" />
    </div>
  );
}
