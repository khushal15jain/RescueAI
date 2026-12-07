import React, { useEffect, useState } from "react";
import {
  Camera,
  Upload,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Sparkles,
  Info,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useRouter } from "@/lib/router";
import { ClassificationMethodBadge } from "@/components/ui/Badges";

interface VisionResult {
  status: "analyzed" | "unavailable" | "demo";
  classificationMethod: string;
  modelLabel: string;
  labels: Array<{
    feature: string;
    detected: boolean;
    confidence?: number;
    notes: string;
  }>;
  summary: string;
  fileMetadata: {
    mimeType: string;
    sizeBytes: number;
    dimensions?: string;
  };
}

export function VisionPage() {
  const { user, addToast } = useAuth();
  const { navigate } = useRouter();

  const [aiStatus, setAiStatus] = useState<{
    visionConfigured: boolean;
    provider: string;
    model: string;
  } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<VisionResult | null>(null);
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
    if (!["image/jpeg", "image/png", "image/webp"].includes(selected.type)) {
      setError("Only JPEG, PNG, and WebP images are supported.");
      return;
    }
    if (selected.size > 5 * 1024 * 1024) {
      setError("Maximum file size is 5 MB.");
      return;
    }
    setError("");
    setFile(selected);
    setPreviewUrl(URL.createObjectURL(selected));
    setResult(null);
  };

  const runAnalysis = async (demoMode: boolean) => {
    if (!user) {
      setError("Please sign in to upload and store disaster damage analyses.");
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
      fd.append("demoMode", String(demoMode));

      const data = await apiFetch<{ analysis: VisionResult; imageUrl: string }>(
        "/api/ai/analyze-image",
        { method: "POST", body: fd }
      );
      setResult(data.analysis);
      await loadHistory();
      addToast({
        title:
          data.analysis.status === "analyzed"
            ? "Vision AI analysis complete"
            : data.analysis.status === "demo"
              ? "Sample demonstration preview generated"
              : "Image uploaded (Vision API unconfigured)",
        variant: data.analysis.status === "analyzed" ? "success" : "info",
      });
    } catch (err: any) {
      setError(err.message || "Image analysis failed.");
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
            Computer Vision — Disaster Damage Detection
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Inspect uploaded disaster photos for visible Floodwater, Waterlogged
            roads, Damaged infrastructure, Debris, and Structural damage.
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
                ? `Vision AI Ready (${aiStatus.provider})`
                : "External Vision AI Key Not Configured"}
            </span>
          </div>
        )}
      </div>

      {!user && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-3 text-xs sm:text-sm text-amber-900">
          <span>
            Please sign in to upload disaster photos and persist damage reports.
          </span>
          <button
            onClick={() => navigate("/login")}
            className="px-4 py-2 rounded-lg bg-[#0B192C] text-white text-xs font-semibold shrink-0"
          >
            Sign In
          </button>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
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
              {file ? file.name : "Click to select JPEG, PNG, or WebP (max 5MB)"}
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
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
              onClick={() => runAnalysis(false)}
              className="w-full py-2.5 rounded-xl bg-[#0B192C] hover:bg-[#16325B] disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-cyan-400" />
              {analyzing ? "Processing Image..." : "Analyze Disaster Image"}
            </button>

            {!aiStatus?.visionConfigured && (
              <button
                type="button"
                disabled={!file || analyzing || !user}
                onClick={() => runAnalysis(true)}
                className="w-full py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 disabled:opacity-50 text-amber-900 text-xs font-semibold cursor-pointer"
              >
                Preview Clearly Labeled Demo Output (Simulation)
              </button>
            )}
          </div>
        </div>

        {/* Results Panel */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              2. Damage Detection Report
            </h2>
            {result && (
              <ClassificationMethodBadge method={result.classificationMethod} />
            )}
          </div>

          {!result ? (
            <div className="p-8 text-center rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500 space-y-2">
              <Info className="w-6 h-6 text-slate-400 mx-auto" />
              <p>
                Upload an image and click <strong>Analyze Disaster Image</strong>{" "}
                to inspect supported damage indicators.
              </p>
              <p>
                Supported features: Floodwater, Waterlogged roads, Damaged
                infrastructure, Debris, and Visible structural damage.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {result.status === "unavailable" && (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">
                      External Vision AI Unavailable (Honest Status)
                    </p>
                    <p className="mt-1">{result.summary}</p>
                  </div>
                </div>
              )}

              {result.status === "demo" && (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">
                      SIMULATED DEMONSTRATION RESULT — NOT REAL AI INFERENCE
                    </p>
                    <p className="mt-1">{result.summary}</p>
                  </div>
                </div>
              )}

              {result.status === "analyzed" && (
                <div className="p-4 rounded-xl bg-cyan-50 border border-cyan-200 text-xs text-slate-800">
                  <p className="font-bold text-cyan-900">{result.modelLabel}</p>
                  <p className="mt-1">{result.summary}</p>
                </div>
              )}

              {/* File Technical Metadata */}
              <div className="grid grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <span className="text-slate-500">Format</span>
                  <p className="font-mono font-semibold text-slate-800 mt-0.5">
                    {result.fileMetadata.mimeType}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <span className="text-slate-500">File Size</span>
                  <p className="font-mono font-semibold text-slate-800 mt-0.5">
                    {(result.fileMetadata.sizeBytes / 1024).toFixed(1)} KB
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <span className="text-slate-500">Dimensions</span>
                  <p className="font-mono font-semibold text-slate-800 mt-0.5">
                    {result.fileMetadata.dimensions || "Verified"}
                  </p>
                </div>
              </div>

              {/* Detection Labels */}
              {result.labels.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                    Feature Inspection
                  </p>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {result.labels.map((lbl) => (
                      <div
                        key={lbl.feature}
                        className="p-3 flex items-center justify-between gap-3 text-xs bg-white"
                      >
                        <div className="flex items-start gap-2.5">
                          {lbl.detected ? (
                            <CheckCircle2 className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
                          ) : (
                            <XCircle className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
                          )}
                          <div>
                            <p className="font-semibold text-slate-900">
                              {lbl.feature}
                            </p>
                            <p className="text-slate-500">{lbl.notes}</p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded font-semibold ${
                              lbl.detected
                                ? "bg-orange-100 text-orange-800"
                                : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {lbl.detected ? "Flagged" : "Not Detected"}
                          </span>
                          {typeof lbl.confidence === "number" && (
                            <p className="text-[10px] font-mono text-slate-500 mt-1">
                              Model score: {Math.round(lbl.confidence * 100)}%
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Stored Vision History */}
      {user && history.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900 mb-4">
            Recent Vision Analysis Logs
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
                <div className="flex items-center justify-between gap-2">
                  <ClassificationMethodBadge
                    method={item.classificationMethod}
                  />
                  <span className="text-[10px] text-slate-400">
                    {new Date(item.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <p className="text-slate-700 line-clamp-2">{item.explanation}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
