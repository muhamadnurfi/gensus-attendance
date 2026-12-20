import { AlertCircle, CheckCircle2, X } from "lucide-react";

export interface FeedbackBannerProps {
  tone: "success" | "error";
  message: string;
  onDismiss?: () => void;
}

/**
 * Shared accessible inline feedback banner (DESIGN.md Section 10).
 * Pairs semantic colors with an explicit icon and ARIA live role.
 */
export function FeedbackBanner({ tone, message, onDismiss }: FeedbackBannerProps) {
  const isError = tone === "error";

  return (
    <div
      role={isError ? "alert" : "status"}
      className={
        isError
          ? "flex items-start justify-between gap-3 rounded-xl border border-status-danger-fg/25 bg-status-danger-bg px-4 py-3 text-sm text-status-danger-fg"
          : "flex items-start justify-between gap-3 rounded-xl border border-status-positive-fg/25 bg-status-positive-bg px-4 py-3 text-sm text-status-positive-fg"
      }
    >
      <div className="flex min-w-0 items-start gap-2.5">
        {isError ? (
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        ) : (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        )}
        <span className="min-w-0">{message}</span>
      </div>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Tutup notifikasi"
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md opacity-75 transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
