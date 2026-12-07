import { X, CheckCircle2, AlertTriangle, Info, AlertCircle } from "lucide-react";
import { useAuth } from "@/context/AuthContext";

export function ToastContainer() {
  const { toasts, removeToast } = useAuth();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-[9999] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
      {toasts.map((t) => {
        const colors = {
          success: "bg-white border-emerald-200 text-slate-900",
          error: "bg-white border-red-300 text-slate-900",
          warning: "bg-white border-amber-300 text-slate-900",
          info: "bg-white border-cyan-200 text-slate-900",
        }[t.variant || "info"];

        const Icon =
          t.variant === "success"
            ? CheckCircle2
            : t.variant === "error"
              ? AlertCircle
              : t.variant === "warning"
                ? AlertTriangle
                : Info;

        const iconColor = {
          success: "text-emerald-600",
          error: "text-red-600",
          warning: "text-amber-600",
          info: "text-cyan-600",
        }[t.variant || "info"];

        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-3 p-3.5 rounded-xl border shadow-lg transition-all ${colors}`}
          >
            <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${iconColor}`} />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold">{t.title}</p>
              {t.description && (
                <p className="text-xs text-slate-600 mt-0.5 break-words">
                  {t.description}
                </p>
              )}
            </div>
            <button
              onClick={() => removeToast(t.id)}
              className="text-slate-400 hover:text-slate-700 p-0.5"
              aria-label="Close notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
