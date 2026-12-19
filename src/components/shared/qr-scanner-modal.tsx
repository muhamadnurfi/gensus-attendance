import jsQR from "jsqr";
import { AlertCircle, Camera, CameraOff, CheckCircle2, Loader2, QrCode } from "lucide-react";
import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { recordQrAttendanceFn } from "@/lib/server/attendance.functions";
import type { AttendanceMutationResult } from "@/modules/attendance/types";

export interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
  sessionId: string;
  sessionName: string;
  onRecorded: (record: AttendanceMutationResult) => Promise<void> | void;
}

interface ScanFeedback {
  tone: "success" | "error";
  title: string;
  detail?: string;
}

export function QrScannerModal({
  open,
  onClose,
  sessionId,
  sessionName,
  onRecorded,
}: QrScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScannedRef = useRef<{ token: string; at: number } | null>(null);
  const inFlightRef = useRef(false);
  const onRecordedRef = useRef(onRecorded);
  onRecordedRef.current = onRecorded;

  const [cameraState, setCameraState] = useState<"idle" | "starting" | "active" | "error">("idle");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualToken, setManualToken] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<ScanFeedback | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraState("idle");
  }, []);

  const submitToken = useCallback(
    async (rawToken: string) => {
      const token = rawToken.trim();
      if (!token || inFlightRef.current) {
        return;
      }

      inFlightRef.current = true;
      setIsSubmitting(true);
      try {
        const result = await recordQrAttendanceFn({
          data: { sessionId, qrToken: token },
        });

        if (!result.ok) {
          setFeedback({
            tone: "error",
            title: "QR tidak dapat dicatat",
            detail: result.message,
          });
          return;
        }

        setFeedback({
          tone: "success",
          title: `${result.data.fullName} (${result.data.participantId})`,
          detail: "Berhasil dicatat sebagai Present.",
        });
        setManualToken("");
        await onRecordedRef.current(result.data);
      } catch {
        setFeedback({
          tone: "error",
          title: "Gagal menghubungi server",
          detail: "Periksa koneksi internet Anda lalu coba pindai ulang.",
        });
      } finally {
        inFlightRef.current = false;
        setIsSubmitting(false);
      }
    },
    [sessionId],
  );

  const startCamera = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCameraState("error");
      setCameraError(
        "Browser ini tidak mendukung akses kamera. Gunakan input token QR di bawah ini.",
      );
      return;
    }

    setCameraState("starting");
    setCameraError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });

      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) {
        stopCamera();
        return;
      }

      video.srcObject = stream;
      await video.play();
      setCameraState("active");

      const scanFrame = () => {
        const currentVideo = videoRef.current;
        const canvas = canvasRef.current;
        if (!currentVideo || !canvas || !streamRef.current) {
          return;
        }

        if (currentVideo.readyState === currentVideo.HAVE_ENOUGH_DATA) {
          const width = currentVideo.videoWidth;
          const height = currentVideo.videoHeight;
          if (width > 0 && height > 0) {
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(currentVideo, 0, 0, width, height);
              const imageData = ctx.getImageData(0, 0, width, height);
              const code = jsQR(imageData.data, width, height, {
                inversionAttempts: "dontInvert",
              });

              if (code?.data) {
                const now = Date.now();
                const last = lastScannedRef.current;
                const isCoolingDown = last && last.token === code.data && now - last.at < 2500;
                if (!isCoolingDown && !inFlightRef.current) {
                  lastScannedRef.current = { token: code.data, at: now };
                  void submitToken(code.data);
                }
              }
            }
          }
        }

        rafRef.current = requestAnimationFrame(scanFrame);
      };

      rafRef.current = requestAnimationFrame(scanFrame);
    } catch {
      setCameraState("error");
      setCameraError(
        "Izin kamera ditolak atau kamera tidak tersedia. Izinkan kamera di browser atau masukkan token QR secara manual.",
      );
    }
  }, [stopCamera, submitToken]);

  useEffect(() => {
    if (open) {
      setFeedback(null);
      lastScannedRef.current = null;
      void startCamera();
    } else {
      stopCamera();
    }

    return () => {
      stopCamera();
    };
  }, [open, startCamera, stopCamera]);

  async function handleManualSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await submitToken(manualToken);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="QR Code Attendance"
      description={`Arahkan kamera ke kartu QR Participant untuk Session "${sessionName}".`}
      className="max-w-xl"
    >
      <div className="space-y-4">
        {/* Live Camera Viewfinder */}
        <div className="relative overflow-hidden rounded-xl border border-border bg-foreground/95">
          <video ref={videoRef} muted playsInline className="aspect-video w-full object-cover" />
          <canvas ref={canvasRef} className="hidden" />

          {cameraState === "active" ? (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-44 w-44 rounded-xl border-2 border-primary-foreground/85 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
            </div>
          ) : null}

          {cameraState === "starting" ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-foreground/80 p-4 text-sm text-card">
              <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
              <span>Meminta izin kamera…</span>
            </div>
          ) : null}

          {cameraState === "error" ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-muted p-6 text-center">
              <CameraOff className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
              <p className="max-w-sm text-sm text-muted-foreground">{cameraError}</p>
              <Button variant="outline" size="sm" onClick={() => void startCamera()}>
                <Camera className="h-4 w-4" aria-hidden="true" />
                <span>Coba Aktifkan Kamera</span>
              </Button>
            </div>
          ) : null}
        </div>

        {/* Scan Result Feedback */}
        {feedback ? (
          <div
            role={feedback.tone === "error" ? "alert" : "status"}
            className={
              feedback.tone === "success"
                ? "flex items-start gap-3 rounded-lg border border-primary/30 bg-status-positive-bg px-4 py-3 text-sm text-status-positive-fg"
                : "flex items-start gap-3 rounded-lg border border-destructive/30 bg-status-danger-bg px-4 py-3 text-sm text-status-danger-fg"
            }
          >
            {feedback.tone === "success" ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            )}
            <div className="min-w-0">
              <p className="font-semibold">{feedback.title}</p>
              {feedback.detail ? <p className="mt-0.5 text-xs">{feedback.detail}</p> : null}
            </div>
          </div>
        ) : null}

        {/* Manual / Hardware Scanner Token Input Fallback */}
        <form
          onSubmit={handleManualSubmit}
          noValidate
          className="rounded-lg border border-border bg-muted/30 p-3.5"
        >
          <Label htmlFor="qr-manual-token" className="text-xs text-muted-foreground">
            Input Token QR (fallback atau scanner eksternal)
          </Label>
          <div className="mt-2 flex gap-2">
            <Input
              id="qr-manual-token"
              placeholder="Tempel atau pindai token QR (mis. qr-dev-gns-0004-v1)"
              spellCheck={false}
              value={manualToken}
              onChange={(event) => setManualToken(event.target.value)}
            />
            <Button type="submit" aria-disabled={isSubmitting ? "true" : undefined}>
              {isSubmitting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <QrCode className="h-4 w-4" aria-hidden="true" />
              )}
              <span>Catat</span>
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
