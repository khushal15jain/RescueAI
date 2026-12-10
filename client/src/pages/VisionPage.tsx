import React, { useEffect, useState, useRef } from "react";
import {
  Camera,
  Upload,
  AlertTriangle,
  Sparkles,
  Info,
  RotateCcw,
  Trash2,
  ShieldCheck,
  Clock,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useRouter } from "@/lib/router";
import {
  ClassificationMethodBadge,
  PriorityBadge,
} from "@/components/ui/Badges";

interface StructuredDisasterVision {
  disaster_type: string;
  description: string;
  hazards: string[];
  visible_damage: string[];
  water_level_estimate: string;
  road_accessibility: string;
  people_visible: string;
  possible_rescue_requirements: string[];
  recommended_precautions: string[];
  severity: "Critical" | "High" | "Medium" | "Low" | "Unknown";
  confidence: number | null;
  uncertainties: string[];
  human_review_required: boolean;
}

interface VisionResponsePayload {
  success: boolean;
  status: "analyzed" | "unconfigured";
  analysis: StructuredDisasterVision | null;
  provider?: string;
  model?: string;
  modelLabel?: string;
  classificationMethod?: string;
  fileMetadata?: {
    mimeType: string;
    sizeBytes: number;
    dimensions?: string;
  };
  analyzedAt?: string;
  imageUrl?: string;
  recordId?: number;
  error?: string;
}

export function VisionPage() {
  const { user, addToast } = useAuth();
  const { navigate } = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [aiStatus, setAiStatus] = useState<{
    visionConfigured: boolean;
    provider: string;
    visionModel?: string;
  } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<VisionResponsePayload | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [error, setError] = useState("");

  const loadHistory = async () => {
    try {
      const h = await apiFetch<{ history: any[] }>("/api/ai/vision-history");
      setHistory(h.history);
    } catch {
      // ignore if unauthenticated
    }
  };

  useEffect(() => {
    apiFetch("/api/ai/status")
      .then((s) => setAiStatus(s))
      .catch(() => {});
    if (user) loadHistory();
  }, [user]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    if (selected.size === 0) {
      setError("Selected image file is empty (0 bytes).");
      return;
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(selected.type)) {
      setError("Only JPG, JPEG, PNG, and WEBP images are supported.");
      return;
    }
    if (selected.size > 5 * 1024 * 1024) {
      setError("Image exceeds the 5 MB maximum upload limit.");
      return;
    }
    setError("");
    setFile(selected);
    setPreviewUrl(URL.createObjectURL(selected));
    setResult(null);
  };

  const clearImage = () => {
    setFile(null);
    setPreviewUrl(null);
    setResult(null);
    setError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (cameraInputRef.current) cameraInputRef.current.value = "";
  };

  const runAnalysis = async () => {
    if (analyzing) return;
    if (!user) {
      setError("Please sign in to upload and analyze disaster images.");
      return;
    }
    if (!file) {
      setError("Please select an image first.");
      return;
    }
    setError("");
    setAnalyzing(true);
    try {
      const fd = new FormData();
      fd.append("image", file);

      const res = await fetch("/api/ai/analyze-image", {
        method: "POST",
        body: fd,
        credentials: "include",
      });

      const data = (await res.json().catch(() => ({}))) as VisionResponsePayload;

      if (!res.ok) {
        if (res.status === 503 && data.status === "unconfigured") {
          setResult({
            success: false,
            status: "unconfigured",
            analysis: null,
            fileMetadata: data.fileMetadata,
            analyzedAt: data.analyzedAt,
            imageUrl: data.imageUrl,
            error:
              data.error ||
              "AI image analysis is not configured. Please configure a vision AI provider.",
          });
          setError(
            data.error ||
              "AI image analysis is not configured. Please configure a vision AI provider."
          );
          await loadHistory();
          return;
        }
        throw new Error(data.error || `Image analysis failed (${res.status})`);
      }

      setResult(data);
      await loadHistory();
      addToast({
        title: "Disaster image analyzed",
        description: `Preliminary type: ${data.analysis?.disaster_type || "Unknown"}`,
        variant: "success",
      });
    } catch (err: any) {
      setError(err.message || "Image analysis failed.");
      addToast({
        title: "Image analysis failed",
        description: err.message,
        variant: "error",
      });
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Camera className="w-6 h-6 text-cyan-600" />
            AI Disaster Image Analysis
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Upload disaster photographs for preliminary visual assessment of
            flooding, structural damage, debris, fire/smoke, and rescue needs.
          </p>
        </div>

        {aiStatus && (
          <div className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs flex items-center gap-2 self-start">
            <span
              className={`w-2 h-2 rounded-full ${
                aiStatus.visionConfigured ? "bg-emerald-500" : "bg-amber-500"
              }`}
            />
            <span className="font-semibold text-slate-700">
              {aiStatus.visionConfigured
                ? `Vision AI Ready (${aiStatus.provider} • ${aiStatus.visionModel})`
                : "Vision AI Not Configured"}
            </span>
          </div>
        )}
      </div>

      {aiStatus && !aiStatus.visionConfigured && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-950 flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">
              AI image analysis is not configured. Please configure a vision AI
              provider.
            </p>
            <p className="text-xs text-amber-900 mt-0.5">
              Set <code className="bg-amber-100 px-1 rounded">OPENAI_API_KEY</code>{" "}
              (with a vision model like <code className="bg-amber-100 px-1 rounded">gpt-4o-mini</code>)
              or <code className="bg-amber-100 px-1 rounded">GEMINI_API_KEY</code>{" "}
              (like <code className="bg-amber-100 px-1 rounded">gemini-2.0-flash</code>)
              on the backend.
            </p>
          </div>
        </div>
      )}

      {!user && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-3 text-xs sm:text-sm text-amber-900">
          <span>
            Please sign in to upload disaster photos and store analysis reports.
          </span>
          <button
            onClick={() => navigate("/login")}
            className="px-4 py-2 rounded-lg bg-[#0B192C] text-white text-xs font-semibold shrink-0 cursor-pointer"
          >
            Sign In
          </button>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 flex items-center justify-between gap-3">
          <span>{error}</span>
          {file && !analyzing && (
            <button
              type="button"
              onClick={runAnalysis}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Retry Analysis
            </button>
          )}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Upload & Preview */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
          <h2 className="text-sm font-bold text-slate-900">
            1. Upload Disaster Photograph
          </h2>

          <label className="flex flex-col items-center justify-center gap-2 p-6 rounded-xl border-2 border-dashed border-slate-300 hover:border-cyan-500 bg-slate-50 cursor-pointer transition-colors text-center">
            <Upload className="w-6 h-6 text-slate-500" />
            <span className="text-xs font-semibold text-slate-700">
              {file
                ? `${file.name} (${(file.size / 1024).toFixed(1)} KB)`
                : "Select JPG, JPEG, PNG, or WEBP (max 5 MB)"}
            </span>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileSelect}
              className="hidden"
            />
          </label>

          <label className="w-full py-2 px-3 rounded-xl border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center justify-center gap-2 cursor-pointer sm:hidden">
            <Camera className="w-4 h-4 text-cyan-600" />
            Take Photo with Camera
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              onChange={handleFileSelect}
              className="hidden"
            />
          </label>

          {previewUrl && (
            <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-900">
              <img
                src={previewUrl}
                alt="Uploaded disaster scene"
                className="w-full max-h-72 object-contain mx-auto"
              />
            </div>
          )}

          <div className="flex flex-col gap-2 pt-2">
            <button
              type="button"
              disabled={!file || analyzing || !user}
              onClick={runAnalysis}
              className="w-full py-2.5 rounded-xl bg-[#0B192C] hover:bg-[#16325B] disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Sparkles
                className={`w-4 h-4 text-cyan-400 ${analyzing ? "animate-spin" : ""}`}
              />
              {analyzing ? "Analyzing Image with Vision AI..." : "Analyze Image"}
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!file || analyzing || !user}
                onClick={runAnalysis}
                className="py-2 rounded-xl border border-slate-300 hover:bg-slate-50 disabled:opacity-40 text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Retry Analysis
              </button>
              <button
                type="button"
                disabled={!file || analyzing}
                onClick={clearImage}
                className="py-2 rounded-xl border border-slate-300 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40 text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Clear Image
              </button>
            </div>
          </div>
        </div>

        {/* Results Panel */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              2. Structured Visual Assessment
            </h2>
            {result?.classificationMethod && (
              <ClassificationMethodBadge method={result.classificationMethod} />
            )}
          </div>

          {!result ? (
            <div className="p-8 text-center rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500 space-y-2">
              <Info className="w-6 h-6 text-slate-400 mx-auto" />
              <p>
                Upload a disaster photograph and click{" "}
                <strong>Analyze Image</strong> to inspect visible hazards,
                damage, road accessibility, and preliminary rescue needs.
              </p>
            </div>
          ) : result.status === "unconfigured" || !result.analysis ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">
                    AI image analysis is not configured. Please configure a
                    vision AI provider.
                  </p>
                  <p className="mt-1">
                    Your image was validated and stored securely, but no fake or
                    simulated AI detections are shown.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4 text-xs">
              {/* Top Classification Banner */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[11px] uppercase text-slate-500 font-semibold">
                      Preliminary Disaster Type
                    </span>
                    <h3 className="text-lg font-extrabold text-slate-900">
                      {result.analysis.disaster_type}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <PriorityBadge priority={result.analysis.severity} />
                    {typeof result.analysis.confidence === "number" && (
                      <span className="px-2.5 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-blue-800 font-mono font-semibold">
                        Confidence: {Math.round(result.analysis.confidence * 100)}%
                      </span>
                    )}
                  </div>
                </div>
                <p className="text-slate-700 leading-relaxed">
                  {result.analysis.description}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500">
                  <span>{result.modelLabel}</span>
                  {result.analyzedAt && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {new Date(result.analyzedAt).toLocaleString()}
                    </span>
                  )}
                </div>
              </div>

              {/* Human Verification Notice */}
              <div className="p-3 rounded-xl bg-cyan-50 border border-cyan-200 text-cyan-950 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-cyan-700 shrink-0" />
                <span>
                  <strong>Human Verification Required:</strong>{" "}
                  {result.analysis.human_review_required
                    ? "Pending administrator verification before operational rescue dispatch."
                    : "Verified"}
                </span>
              </div>

              {/* Situational Estimates */}
              <div className="grid sm:grid-cols-3 gap-2.5">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 font-semibold">
                    Water Level (Visual)
                  </span>
                  <p className="font-bold text-slate-900 mt-0.5">
                    {result.analysis.water_level_estimate || "Unknown"}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 font-semibold">
                    Road Accessibility
                  </span>
                  <p className="font-bold text-slate-900 mt-0.5">
                    {result.analysis.road_accessibility || "Unknown"}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 font-semibold">
                    People Visible
                  </span>
                  <p className="font-bold text-slate-900 mt-0.5">
                    {result.analysis.people_visible || "Unknown"}
                  </p>
                </div>
              </div>

              {/* Lists Grid */}
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl border border-slate-200 space-y-1.5">
                  <p className="font-bold text-slate-800 uppercase text-[11px]">
                    Visible Hazards
                  </p>
                  {result.analysis.hazards.length === 0 ? (
                    <p className="text-slate-400">None clearly identified</p>
                  ) : (
                    <ul className="list-disc pl-4 space-y-1 text-slate-700">
                      {result.analysis.hazards.map((h) => (
                        <li key={h}>{h}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 space-y-1.5">
                  <p className="font-bold text-slate-800 uppercase text-[11px]">
                    Visible Damage
                  </p>
                  {result.analysis.visible_damage.length === 0 ? (
                    <p className="text-slate-400">None clearly identified</p>
                  ) : (
                    <ul className="list-disc pl-4 space-y-1 text-slate-700">
                      {result.analysis.visible_damage.map((d) => (
                        <li key={d}>{d}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 space-y-1.5">
                  <p className="font-bold text-slate-800 uppercase text-[11px]">
                    Possible Rescue Requirements
                  </p>
                  {result.analysis.possible_rescue_requirements.length === 0 ? (
                    <p className="text-slate-400">Requires human assessment</p>
                  ) : (
                    <ul className="list-disc pl-4 space-y-1 text-slate-700">
                      {result.analysis.possible_rescue_requirements.map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="p-3.5 rounded-xl border border-slate-200 space-y-1.5">
                  <p className="font-bold text-slate-800 uppercase text-[11px]">
                    Uncertainties & Precautions
                  </p>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700">
                    {result.analysis.uncertainties.map((u) => (
                      <li key={u} className="text-amber-800">
                        {u}
                      </li>
                    ))}
                    {result.analysis.recommended_precautions.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Stored Vision History */}
      {user && history.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900 mb-4">
            Your Recent Vision Analysis Logs
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {history.slice(0, 6).map((item) => (
              <div
                key={item.id}
                className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2 text-xs"
              >
                {item.imageUrl && (
                  <img
                    src={item.imageUrl}
                    alt="Analyzed disaster scene"
                    className="h-32 w-full object-cover rounded-lg border border-slate-200"
                  />
                )}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <ClassificationMethodBadge
                    method={item.classificationMethod}
                  />
                  <span className="text-[10px] text-slate-500 font-semibold uppercase">
                    {item.analysisStatus}
                  </span>
                </div>
                <p className="font-bold text-slate-900">
                  {item.humanCorrectedCategory || item.category} •{" "}
                  {item.humanCorrectedSeverity || item.priority}
                </p>
                <p className="text-slate-700 line-clamp-2">{item.explanation}</p>
                <div className="pt-1 flex justify-end">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await apiFetch(`/api/ai/vision/${item.id}`, {
                          method: "DELETE",
                        });
                        addToast({
                          title: "Image analysis deleted",
                          variant: "success",
                        });
                        await loadHistory();
                      } catch (err: any) {
                        addToast({ title: err.message, variant: "error" });
                      }
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:text-rose-700 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" /> Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
