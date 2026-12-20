import { AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "destructive" | "default";
  isPending?: boolean;
}

/**
 * Shared accessible confirmation dialog for destructive and consequential actions
 * (DESIGN.md Section 2.4, 9.1, and 10 — replaces browser-native `window.confirm`).
 */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Konfirmasi",
  cancelLabel = "Batal",
  tone = "default",
  isPending = false,
}: ConfirmDialogProps) {
  const isDestructive = tone === "destructive";

  return (
    <Modal open={open} onClose={onClose} title={title} className="max-w-md">
      <div className="space-y-5">
        <div
          className={
            isDestructive
              ? "flex items-start gap-3 rounded-lg border border-status-danger-fg/20 bg-status-danger-bg/70 p-3.5 text-sm text-status-danger-fg"
              : "flex items-start gap-3 rounded-lg border border-brand-mid bg-brand-soft/70 p-3.5 text-sm text-foreground"
          }
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="leading-relaxed">{description}</p>
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={isPending} onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button
            variant={isDestructive ? "destructive" : "default"}
            aria-disabled={isPending ? "true" : undefined}
            onClick={() => {
              if (!isPending) {
                void onConfirm();
              }
            }}
          >
            {isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            <span>{confirmLabel}</span>
          </Button>
        </div>
      </div>
    </Modal>
  );
}
