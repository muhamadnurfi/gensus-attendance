import { Printer, RefreshCw } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

export interface QrCardProps {
  participantId: string;
  fullName: string;
  group: string | null;
  village: string;
  qrToken: string;
  canRegenerate: boolean;
  isRegenerating?: boolean;
  onRegenerate?: () => void;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function QrCard({
  participantId,
  fullName,
  group,
  village,
  qrToken,
  canRegenerate,
  isRegenerating = false,
  onRegenerate,
}: QrCardProps) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(qrToken, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: "M",
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl(null);
      });

    return () => {
      active = false;
    };
  }, [qrToken]);

  function handlePrintCard() {
    if (!dataUrl?.startsWith("data:image/")) return;
    const printWindow = window.open("", "_blank", "width=420,height=560");
    if (!printWindow) return;
    const safeId = escapeHtml(participantId);
    const safeName = escapeHtml(fullName);
    const safeMeta = escapeHtml([group, village].filter(Boolean).join(" · "));
    printWindow.document.write(`<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Kartu QR — ${safeId}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; display: flex; justify-content: center; padding: 24px; margin: 0; color: #243b3d; }
    .card { border: 1px solid #dce9ea; border-radius: 12px; padding: 24px; text-align: center; width: 280px; }
    .brand { font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: #1f7a80; font-weight: 700; }
    .name { font-size: 18px; font-weight: 700; margin: 10px 0 4px; }
    .meta { font-size: 13px; color: #586c6f; margin: 0 0 16px; }
    img { width: 220px; height: 220px; display: block; margin: 0 auto 12px; }
    .id { font-family: ui-monospace, monospace; font-size: 14px; font-weight: 600; background: #e3fdfd; color: #1b656a; padding: 4px 10px; border-radius: 6px; display: inline-block; }
  </style>
</head>
<body>
  <div class="card">
    <div class="brand">GENSUS Attendance Card</div>
    <div class="name">${safeName}</div>
    <div class="meta">${safeMeta}</div>
    <img src="${dataUrl}" alt="QR Code ${safeId}" />
    <div class="id">${safeId}</div>
  </div>
  <script>window.onload = () => { window.print(); };</script>
</body>
</html>`);
    printWindow.document.close();
  }

  return (
    <div className="flex flex-col items-center rounded-xl border border-border bg-muted/30 p-5 text-center">
      <p className="text-xs font-semibold uppercase tracking-wider text-primary">Kartu QR GENSUS</p>
      <p className="mt-1 text-base font-semibold text-foreground">{fullName}</p>
      <p className="text-xs text-muted-foreground">
        {[group, village].filter(Boolean).join(" · ")}
      </p>

      <div className="my-4 flex h-56 w-56 items-center justify-center rounded-lg border border-border bg-card p-3 shadow-2xs">
        {dataUrl ? (
          <img
            src={dataUrl}
            alt={`QR Code untuk ${fullName} (${participantId})`}
            className="h-full w-full object-contain"
          />
        ) : (
          <span className="text-xs text-muted-foreground">Menyiapkan QR Code…</span>
        )}
      </div>

      <p className="rounded-md bg-muted px-2.5 py-1 font-mono text-xs font-medium text-foreground">
        {participantId}
      </p>
      <p className="mt-2 max-w-xs text-xs text-muted-foreground">
        QR Code hanya berisi token unik tervalidasi backend dan tidak memuat data pribadi berlebih.
      </p>

      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <Button variant="outline" size="sm" onClick={handlePrintCard} disabled={!dataUrl}>
          <Printer className="h-4 w-4" aria-hidden="true" />
          <span>Cetak Kartu QR</span>
        </Button>
        {canRegenerate && onRegenerate ? (
          <Button
            variant="secondary"
            size="sm"
            aria-disabled={isRegenerating ? "true" : undefined}
            onClick={onRegenerate}
          >
            <RefreshCw
              className={isRegenerating ? "h-4 w-4 animate-spin" : "h-4 w-4"}
              aria-hidden="true"
            />
            <span>Regenerasi Token</span>
          </Button>
        ) : null}
      </div>
    </div>
  );
}
