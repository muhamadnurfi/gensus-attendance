import {
  Activity,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  QrCode,
  Radio,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

const PREVIEW_BARS = [
  { label: "Jul", pct: 74 },
  { label: "Agu", pct: 81 },
  { label: "Sep", pct: 78 },
  { label: "Okt", pct: 88 },
  { label: "Nov", pct: 91 },
  { label: "Des", pct: 94, active: true },
];

const PREVIEW_CHECKINS = [
  { initials: "AR", code: "GNS-14", label: "QR Verified · Remaja", time: "19:02 WIB" },
  { initials: "NF", code: "GNS-27", label: "QR Verified · Muda-Mudi", time: "19:04 WIB" },
  {
    initials: "ZM",
    code: "GNS-31",
    label: "Closing Roll Call · Sampai Selesai",
    time: "20:55 WIB",
  },
];

/**
 * Purely decorative visual showcase for the Login split-screen right panel.
 * Styled in GENSUS Eco-Tech dark charcoal (`#191C21`) with a warm off-white (`#FAFBF8`)
 * live preview card and sage pill rows matching the authenticated workspace.
 * Marked `aria-hidden="true"` so assistive technologies stay focused on the login form.
 */
export function LoginShowcase() {
  return (
    <div
      data-surface="dark"
      aria-hidden="true"
      className="relative flex h-full min-h-dvh flex-col justify-between overflow-hidden bg-card p-8 text-foreground xl:p-12"
    >
      {/* Architectural Dot Grid & Ambient Eco-Tech Sage Glows */}
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            "radial-gradient(circle at 1px 1px, rgb(182 204 157 / 0.45) 1px, transparent 0)",
          backgroundSize: "28px 28px",
        }}
      />
      <div className="pointer-events-none absolute -top-24 -right-24 h-80 w-80 rounded-full bg-brand/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-28 -left-20 h-96 w-96 rounded-full bg-primary-hover/15 blur-3xl" />
      <div className="pointer-events-none absolute top-1/2 left-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand/10 blur-3xl" />

      {/* Top Tag Pills */}
      <div className="relative z-10 flex items-center justify-between gap-4">
        <div className="eco-mono-label inline-flex items-center gap-2 rounded-full border border-border bg-secondary/80 px-3.5 py-1.5 text-xs font-medium text-foreground backdrop-blur-md">
          <Sparkles className="h-3.5 w-3.5 text-primary" />
          <span>Next-Gen Attendance Platform</span>
        </div>
        <div className="eco-mono-label inline-flex items-center gap-1.5 rounded-full border border-brand/35 bg-brand-soft/80 px-3 py-1 text-[11px] font-medium text-primary backdrop-blur-md">
          <span className="h-1.5 w-1.5 rounded-full bg-brand motion-safe:animate-pulse" />
          <span>Real-Time Cloud Sync</span>
        </div>
      </div>

      {/* Center Stage: Warm Off-White Eco-Tech Attendance Preview */}
      <div className="relative z-10 mx-auto my-8 w-full max-w-xl">
        {/* Floating Top-Right Chip */}
        <div className="mb-3 flex justify-end">
          <div className="inline-flex items-center gap-2.5 rounded-2xl border border-border bg-secondary/90 px-3.5 py-2 shadow-lg backdrop-blur-md">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-primary ring-1 ring-inset ring-brand-mid/60">
              <QrCode className="h-4 w-4" />
            </span>
            <div className="leading-tight">
              <p className="text-xs font-semibold text-foreground">QR Token Verification</p>
              <p className="text-[11px] text-muted-foreground">
                Validasi server &amp; anti-duplikat
              </p>
            </div>
          </div>
        </div>

        {/* Main Warm Off-White Card Preview (mirrors authenticated #FAFBF8 + #F1F3EC UI) */}
        <div className="rounded-[28px] border border-white/25 bg-[#FAFBF8] p-5 text-[#111827] shadow-2xl xl:p-6">
          {/* Mock Card Header */}
          <div className="flex items-center justify-between gap-3 pb-4">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EBF1E2] text-[#2F4B26] ring-1 ring-inset ring-[#CDD8BF]">
                <Activity className="h-4 w-4" />
              </span>
              <div>
                <p className="eco-display text-base text-[#111827]">Live Session Overview</p>
                <p className="eco-mono-label text-[11px] text-[#4B5563]">
                  Pengajian Rutin · 19:00–21:00 WIB
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border border-[#1F5129]/20 bg-[#E7F3E6] px-2.5 py-0.5 text-[11px] font-medium text-[#1F5129]">
              <Radio className="h-3 w-3" />
              <span>Berlangsung</span>
            </span>
          </div>

          {/* 3 Compact KPI Tiles */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl bg-[#F1F3EC] p-3">
              <p className="eco-mono-label text-[10px] font-medium text-[#4B5563]">
                Attendance Rate
              </p>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="eco-metric-value text-lg font-semibold tracking-tight text-[#2F4B26] tabular-nums">
                  94.2%
                </span>
                <span className="rounded-full bg-[#E7F3E6] px-1.5 py-0.5 text-[10px] font-medium text-[#1F5129]">
                  +6.4%
                </span>
              </div>
            </div>
            <div className="rounded-2xl bg-[#F1F3EC] p-3">
              <p className="eco-mono-label text-[10px] font-medium text-[#4B5563]">Peserta Hadir</p>
              <p className="eco-metric-value mt-1 text-lg font-semibold tracking-tight text-[#111827] tabular-nums">
                49<span className="font-sans text-xs font-normal text-[#4B5563]">/52</span>
              </p>
            </div>
            <div className="rounded-2xl bg-[#F1F3EC] p-3">
              <p className="eco-mono-label text-[10px] font-medium text-[#4B5563]">Roll Call</p>
              <p className="eco-metric-value mt-1 text-lg font-semibold tracking-tight text-[#111827] tabular-nums">
                46<span className="font-sans text-xs font-medium text-[#1F5129]"> OK</span>
              </p>
            </div>
          </div>

          {/* Mini Bar Trend + Pill-Row Feed Split */}
          <div className="mt-4 grid grid-cols-12 gap-3">
            {/* 6-Month Participation Spark Chart */}
            <div className="col-span-5 rounded-2xl border border-[#8C9680]/25 bg-[#FAFBF8] p-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#111827]">Tren Partisipasi</span>
                <BarChart3 className="h-3.5 w-3.5 text-[#2F4B26]" />
              </div>
              <div className="mt-3 grid h-24 grid-cols-6 items-end gap-1.5">
                {PREVIEW_BARS.map((bar) => (
                  <div
                    key={bar.label}
                    className="flex h-full flex-col items-center justify-end gap-1"
                  >
                    <div className="flex h-full w-full items-end rounded-md bg-[#F1F3EC] p-0.5">
                      <div
                        className={
                          bar.active
                            ? "w-full rounded-sm bg-[#2F4B26]"
                            : "w-full rounded-sm bg-[#B6CC9D]"
                        }
                        style={{ height: `${bar.pct}%` }}
                      />
                    </div>
                    <span className="eco-mono-label text-[9px] font-medium text-[#4B5563]">
                      {bar.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Recent Verified Check-Ins in Eco-Tech Pill Rows */}
            <div className="col-span-7 rounded-2xl border border-[#8C9680]/25 bg-[#FAFBF8] p-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#111827]">Aktivitas Terbaru</span>
                <span className="eco-mono-label text-[10px] font-medium text-[#2F4B26]">
                  PostgreSQL Live
                </span>
              </div>
              <div className="mt-2.5 space-y-1.5">
                {PREVIEW_CHECKINS.map((row, idx) => (
                  <div
                    key={row.code}
                    className={
                      idx % 2 === 0
                        ? "flex items-center justify-between gap-2 rounded-full bg-[#F1F3EC] px-2.5 py-1.5"
                        : "flex items-center justify-between gap-2 rounded-full bg-[#FAFBF8] px-2.5 py-1.5"
                    }
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#EBF1E2] text-[10px] font-semibold text-[#2F4B26]">
                        {row.initials}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-mono text-[11px] font-semibold text-[#111827]">
                          {row.code}
                        </p>
                        <p className="truncate text-[10px] text-[#4B5563]">{row.label}</p>
                      </div>
                    </div>
                    <span className="flex shrink-0 items-center gap-1 text-[10px] text-[#4B5563] tabular-nums">
                      <CheckCircle2 className="h-3 w-3 text-[#1F5129]" />
                      <span>{row.time}</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Floating Bottom-Left Chip */}
        <div className="mt-3 flex justify-start">
          <div className="inline-flex items-center gap-2.5 rounded-2xl border border-border bg-secondary/90 px-3.5 py-2 shadow-lg backdrop-blur-md">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-primary ring-1 ring-inset ring-brand-mid/60">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <div className="leading-tight">
              <p className="text-xs font-semibold text-foreground">Role-Based &amp; Audited</p>
              <p className="text-[11px] text-muted-foreground">
                Admin &amp; Panitia · Append-only Audit Log
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Editorial Tagline & Capabilities */}
      <div className="relative z-10 space-y-3 border-t border-border pt-5">
        <p className="eco-display text-xl tracking-tight text-foreground xl:text-2xl">
          Track Attendance. Manage Sessions. Understand Participation.
        </p>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary/80 px-3 py-1 backdrop-blur-xs">
            <QrCode className="h-3.5 w-3.5 text-primary" />
            <span>QR &amp; Manual Check-In</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary/80 px-3 py-1 backdrop-blur-xs">
            <ClipboardCheck className="h-3.5 w-3.5 text-primary" />
            <span>Closing Roll Call</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary/80 px-3 py-1 backdrop-blur-xs">
            <BarChart3 className="h-3.5 w-3.5 text-primary" />
            <span>Monthly Recap &amp; Export</span>
          </span>
        </div>
      </div>
    </div>
  );
}
