import React, { useState, useEffect } from "react";
import {
  ShieldAlert,
  Crosshair,
  Upload,
  Brain,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Clock,
  MapPin,
} from "lucide-react";
import { EMERGENCY_CATEGORIES } from "@shared/constants";
import { apiFetch, type EmergencyRequest } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useRouter } from "@/lib/router";
import {
  PriorityBadge,
  ClassificationMethodBadge,
} from "@/components/ui/Badges";

interface ClassificationPreview {
  category: string;
  priority: string;
  affectedPeople: number | null;
  medicalRequired: boolean;
  keywords: string[];
  explanation: string;
  classificationMethod: string;
  modelLabel: string;
}

export function SosPage() {
  const { user, addToast } = useAuth();
  const { navigate, search } = useRouter();

  const params = new URLSearchParams(search);

  const [category, setCategory] = useState<string>(
    params.get("cat") || "Flood"
  );
  const [description, setDescription] = useState(params.get("desc") || "");
  const [affectedPeople, setAffectedPeople] = useState(
    params.get("people") || "1"
  );
  const [contactInfo, setContactInfo] = useState("");
  const [latitude, setLatitude] = useState("16.5062");
  const [longitude, setLongitude] = useState("80.6480");
  const [gpsStatus, setGpsStatus] = useState<
    "idle" | "detecting" | "captured" | "manual"
  >("idle");
  const [address, setAddress] = useState("");
  const [reportedAt, setReportedAt] = useState(() => {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    return now.toISOString().slice(0, 16);
  });

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [aiPreview, setAiPreview] = useState<ClassificationPreview | null>(
    null
  );
  const [analyzingAi, setAnalyzingAi] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `sos-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );

  const [submittedResult, setSubmittedResult] = useState<{
    emergency: EmergencyRequest;
    aiAnalysis: any;
    disclaimer: string;
  } | null>(null);

  useEffect(() => {
    if (user?.phone && !contactInfo) {
      setContactInfo(user.phone);
    }
  }, [user, contactInfo]);

  const detectLocation = () => {
    if (!navigator.geolocation) {
      setGpsStatus("manual");
      addToast({
        title: "Geolocation unsupported",
        description: "Please enter GPS latitude and longitude manually.",
        variant: "warning",
      });
      return;
    }

    setGpsStatus("detecting");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude.toFixed(6));
        setLongitude(pos.coords.longitude.toFixed(6));
        setGpsStatus("captured");
        addToast({
          title: "GPS Coordinates Captured",
          description: `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`,
          variant: "success",
        });
      },
      () => {
        setGpsStatus("manual");
        addToast({
          title: "GPS unavailable or denied",
          description:
            "You can enter coordinates manually or adjust the default location.",
          variant: "warning",
        });
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!validTypes.includes(file.type)) {
      setError("Only JPEG, PNG, and WebP images are allowed.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Image file must be smaller than 5 MB.");
      return;
    }

    setError("");
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const runAiPreview = async () => {
    if (description.trim().length < 5) {
      setError("Please enter at least 5 characters in the description to run AI triage.");
      return;
    }
    setError("");
    setAnalyzingAi(true);
    try {
      const res = await apiFetch<{ classification: ClassificationPreview }>(
        "/api/ai/classify",
        {
          method: "POST",
          body: JSON.stringify({ description, categoryHint: category }),
        }
      );
      setAiPreview(res.classification);
      if (res.classification.affectedPeople) {
        setAffectedPeople(String(res.classification.affectedPeople));
      }
    } catch (err: any) {
      setError(err.message || "AI preview failed.");
    } finally {
      setAnalyzingAi(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setError("Please sign in or register first so you can track your SOS status.");
      return;
    }

    setError("");
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("category", category);
      formData.append("description", description);
      formData.append("affectedPeople", affectedPeople);
      formData.append("contactInfo", contactInfo);
      formData.append("latitude", latitude);
      formData.append("longitude", longitude);
      formData.append("address", address);
      formData.append("reportedAt", reportedAt);
      formData.append("idempotencyKey", idempotencyKey);
      if (imageFile) {
        formData.append("image", imageFile);
      }

      const data = await apiFetch<{
        emergency: EmergencyRequest;
        aiAnalysis: any;
        disclaimer: string;
      }>("/api/emergencies", {
        method: "POST",
        body: formData,
      });

      setSubmittedResult(data);
      setIdempotencyKey(
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `sos-${Date.now()}-${Math.random().toString(36).slice(2)}`
      );
      addToast({
        title: `SOS Submitted: ${data.emergency.emergencyCode}`,
        description: `Priority classified as ${data.emergency.priority}`,
        variant: "success",
      });
    } catch (err: any) {
      setError(err.message || "Failed to submit SOS request.");
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedResult) {
    const { emergency, aiAnalysis, disclaimer } = submittedResult;
    return (
      <div className="max-w-3xl mx-auto px-4 py-10">
        <div className="bg-white rounded-2xl border border-emerald-200 shadow-sm p-6 sm:p-8 space-y-6">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                Emergency Request Recorded
              </p>
              <h1 className="text-2xl font-bold text-slate-900 mt-1">
                Emergency ID:{" "}
                <span className="font-mono text-blue-700">
                  {emergency.emergencyCode}
                </span>
              </h1>
              <p className="text-sm text-slate-600 mt-1">
                Your SOS has been saved in PostgreSQL and appears on the Live
                Rescue Map for triage.
              </p>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200 text-sm">
            <div>
              <span className="text-xs text-slate-500">Category & Status</span>
              <p className="font-semibold text-slate-900 mt-0.5">
                {emergency.category} • {emergency.status}
              </p>
            </div>
            <div>
              <span className="text-xs text-slate-500">AI Priority Assessment</span>
              <div className="flex items-center gap-2 mt-1 flex-wrap">
                <PriorityBadge priority={emergency.priority} />
                <ClassificationMethodBadge
                  method={emergency.classificationMethod}
                />
              </div>
            </div>
            <div className="sm:col-span-2">
              <span className="text-xs text-slate-500">AI Triage Explanation</span>
              <p className="text-xs text-slate-700 mt-1">
                {aiAnalysis?.explanation}
              </p>
            </div>
            <div className="sm:col-span-2">
              <span className="text-xs text-slate-500">Coordinates & Location</span>
              <p className="text-xs font-mono text-slate-700 mt-0.5">
                {emergency.latitude}, {emergency.longitude} — {emergency.address}
              </p>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              <strong>Honest Emergency Notice:</strong> {disclaimer} If life is
              in immediate danger, also call your local official emergency
              services directly.
            </span>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => navigate("/dashboard")}
              className="px-5 py-2.5 rounded-xl bg-[#0B192C] text-white text-sm font-semibold hover:bg-[#16325B]"
            >
              Track My Request Status
            </button>
            <button
              onClick={() => navigate("/map")}
              className="px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
            >
              View on Live Rescue Map
            </button>
            <button
              onClick={() => {
                setSubmittedResult(null);
                setDescription("");
                setImageFile(null);
                setImagePreview(null);
                setAiPreview(null);
              }}
              className="px-5 py-2.5 rounded-xl text-blue-600 text-sm font-semibold hover:underline"
            >
              Submit Another SOS
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 sm:py-10">
      {/* Urgent Header Banner */}
      <div className="bg-gradient-to-r from-red-700 to-red-600 text-white rounded-2xl p-6 shadow-md mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-7 h-7 text-white" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
              Emergency SOS Request Form
            </h1>
            <p className="text-xs sm:text-sm text-red-100 mt-1">
              Submit your emergency location and situation for AI priority triage
              and rescue team coordination.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={detectLocation}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white text-red-700 font-bold text-xs sm:text-sm hover:bg-red-50 shrink-0 shadow cursor-pointer"
        >
          <Crosshair
            className={`w-4 h-4 ${gpsStatus === "detecting" ? "animate-spin" : ""}`}
          />
          {gpsStatus === "detecting"
            ? "Detecting GPS..."
            : gpsStatus === "captured"
              ? "GPS Captured ✓"
              : "Capture My GPS"}
        </button>
      </div>

      {!user && (
        <div className="mb-6 p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs sm:text-sm text-amber-900">
            <strong>Sign in required to submit & track SOS:</strong> Please
            sign in (or use a Citizen Demo account on the Login page) before
            submitting.
          </div>
          <div className="flex gap-2 shrink-0">
            <button
              onClick={() => navigate("/login")}
              className="px-4 py-2 rounded-lg bg-[#0B192C] text-white text-xs font-semibold"
            >
              Sign In
            </button>
            <button
              onClick={() => navigate("/register")}
              className="px-4 py-2 rounded-lg border border-amber-400 text-amber-900 text-xs font-semibold"
            >
              Register
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="mb-6 p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 font-medium">
          {error}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5"
        >
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Emergency Category *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
              >
                {EMERGENCY_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Number of Affected People *
              </label>
              <input
                type="number"
                min={1}
                max={10000}
                required
                value={affectedPeople}
                onChange={(e) => setAffectedPeople(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-slate-700">
                Emergency Description *
              </label>
              <button
                type="button"
                onClick={runAiPreview}
                disabled={analyzingAi}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
              >
                <Brain className="w-3.5 h-3.5" />
                {analyzingAi ? "Analyzing..." : "Preview AI Priority Triage"}
              </button>
            </div>
            <textarea
              rows={4}
              required
              minLength={10}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder='Example: "My house is flooded and five people are trapped on the roof."'
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Contact Phone / Info *
              </label>
              <input
                type="text"
                required
                value={contactInfo}
                onChange={(e) => setContactInfo(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-slate-400" /> Date & Time
                </span>
              </label>
              <input
                type="datetime-local"
                value={reportedAt}
                onChange={(e) => setReportedAt(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-slate-400" /> Address or Nearby Landmark *
              </span>
            </label>
            <input
              type="text"
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="House/Street, Colony, Nearby Temple/School/Junction"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                GPS Latitude *
              </label>
              <input
                type="number"
                step="any"
                required
                value={latitude}
                onChange={(e) => {
                  setLatitude(e.target.value);
                  setGpsStatus("manual");
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                GPS Longitude *
              </label>
              <input
                type="number"
                step="any"
                required
                value={longitude}
                onChange={(e) => {
                  setLongitude(e.target.value);
                  setGpsStatus("manual");
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono text-xs"
              />
            </div>
            <p className="sm:col-span-2 text-[11px] text-slate-500">
              Click <strong>Capture My GPS</strong> above for automatic location,
              or enter coordinates manually if GPS is unavailable.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Upload Situation Photo (Optional — JPEG, PNG, WebP up to 5MB)
            </label>
            <label className="flex items-center justify-center gap-2 px-4 py-4 rounded-xl border-2 border-dashed border-slate-300 hover:border-cyan-500 bg-slate-50 cursor-pointer transition-colors">
              <Upload className="w-4 h-4 text-slate-500" />
              <span className="text-xs font-medium text-slate-600">
                {imageFile ? imageFile.name : "Choose disaster photo to attach"}
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleImageChange}
                className="hidden"
              />
            </label>
            {imagePreview && (
              <div className="mt-3">
                <img
                  src={imagePreview}
                  alt="Emergency upload preview"
                  className="h-36 rounded-xl border border-slate-200 object-cover"
                />
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting || !user}
            className="w-full py-3.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-bold text-sm sm:text-base flex items-center justify-center gap-2 shadow-md cursor-pointer transition-colors"
          >
            <ShieldAlert className="w-5 h-5" />
            {submitting ? "Submitting SOS..." : "Submit Emergency SOS Request"}
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        {/* Right AI Preview & Safety Column */}
        <div className="lg:col-span-4 space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Brain className="w-5 h-5 text-blue-600" />
              <h2 className="text-sm font-bold text-slate-900">
                AI Emergency Classification
              </h2>
            </div>

            {aiPreview ? (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Predicted Category</span>
                  <span className="font-bold text-slate-900">
                    {aiPreview.category}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Assessed Priority</span>
                  <PriorityBadge priority={aiPreview.priority} />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Medical Support</span>
                  <span className="font-semibold">
                    {aiPreview.medicalRequired ? "Likely Needed" : "Not Flagged"}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 leading-relaxed">
                  {aiPreview.explanation}
                </div>
                <div className="pt-1">
                  <ClassificationMethodBadge
                    method={aiPreview.classificationMethod}
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    {aiPreview.modelLabel}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 leading-relaxed">
                Type your emergency description and click{" "}
                <strong>Preview AI Priority Triage</strong> — or submit directly
                and AI classification will run automatically.
              </p>
            )}
          </div>

          <div className="bg-[#0B192C] text-white rounded-2xl p-5 space-y-2.5 text-xs">
            <p className="font-bold text-cyan-300 uppercase tracking-wider text-[11px]">
              Coordination Disclaimer
            </p>
            <p className="text-slate-300 leading-relaxed">
              Submitting an SOS logs your incident in the RescueGrid AI database
              for coordinators, rescue teams, and volunteers. It does{" "}
              <strong>not</strong> replace or automatically dial government
              emergency services (such as 112 / 911).
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
