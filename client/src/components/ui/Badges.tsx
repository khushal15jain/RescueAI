import type {
  PriorityLevel,
  ClassificationMethod,
} from "@shared/constants";

export function PriorityBadge({ priority }: { priority: PriorityLevel | string }) {
  const styles: Record<string, string> = {
    Critical: "bg-red-50 text-red-700 border-red-200 ring-1 ring-red-500/20",
    High: "bg-orange-50 text-orange-700 border-orange-200",
    Medium: "bg-amber-50 text-amber-800 border-amber-200",
    Low: "bg-emerald-50 text-emerald-700 border-emerald-200",
  };
  const dot: Record<string, string> = {
    Critical: "bg-red-600 animate-pulse",
    High: "bg-orange-500",
    Medium: "bg-amber-500",
    Low: "bg-emerald-600",
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${styles[priority] || "bg-slate-100 text-slate-700 border-slate-200"}`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${dot[priority] || "bg-slate-400"}`}
      />
      {priority}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    REPORTED: "bg-slate-100 text-slate-700 border-slate-200",
    UNDER_REVIEW: "bg-sky-50 text-sky-700 border-sky-200",
    TEAM_ASSIGNED: "bg-indigo-50 text-indigo-700 border-indigo-200",
    ASSIGNED: "bg-indigo-50 text-indigo-700 border-indigo-200",
    TEAM_DISPATCHED: "bg-blue-50 text-blue-700 border-blue-200",
    DISPATCHED: "bg-blue-50 text-blue-700 border-blue-200",
    TEAM_ARRIVED: "bg-cyan-50 text-cyan-800 border-cyan-200",
    ARRIVED: "bg-cyan-50 text-cyan-800 border-cyan-200",
    RESCUE_IN_PROGRESS: "bg-amber-50 text-amber-800 border-amber-200",
    PARTIALLY_RESCUED: "bg-orange-50 text-orange-800 border-orange-200",
    RESCUE_COMPLETED: "bg-emerald-50 text-emerald-700 border-emerald-200",
    INCIDENT_CLOSED: "bg-teal-50 text-teal-800 border-teal-200",
    RETURNING: "bg-slate-100 text-slate-700 border-slate-300",
    AVAILABLE: "bg-emerald-50 text-emerald-700 border-emerald-200",
    REJECTED: "bg-rose-50 text-rose-700 border-rose-200",
    CANCELLED: "bg-rose-50 text-rose-700 border-rose-200",
  };

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-semibold border ${styles[status] || "bg-slate-100 text-slate-700 border-slate-200"}`}
    >
      {status.replace(/_/g, " ")}
    </span>
  );
}

export function ClassificationMethodBadge({
  method,
}: {
  method: ClassificationMethod | string;
}) {
  const map: Record<string, { label: string; cls: string }> = {
    ai_llm: {
      label: "AI LLM Classification",
      cls: "bg-blue-50 text-blue-700 border-blue-200",
    },
    rule_based: {
      label: "Rule-Based Fallback",
      cls: "bg-slate-100 text-slate-700 border-slate-300",
    },
    admin_override: {
      label: "Admin Verified",
      cls: "bg-purple-50 text-purple-700 border-purple-200",
    },
    vision_llm: {
      label: "Vision AI Model",
      cls: "bg-cyan-50 text-cyan-700 border-cyan-200",
    },
    vision_demo: {
      label: "DEMO Result (Simulated)",
      cls: "bg-amber-50 text-amber-800 border-amber-300",
    },
    vision_unavailable: {
      label: "Vision API Unconfigured",
      cls: "bg-slate-100 text-slate-600 border-slate-300",
    },
  };
  const info = map[method] || {
    label: method,
    cls: "bg-slate-100 text-slate-700 border-slate-200",
  };

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border ${info.cls}`}
    >
      {info.label}
    </span>
  );
}

export function DemoBadge() {
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-300">
      DEMO DATA
    </span>
  );
}
