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
  { code: "GNS-0014", label: "QR Verified · Remaja", time: "19:02 WIB" },
  { code: "GNS-0027", label: "QR Verified · Muda-Mudi", time: "19:04 WIB" },
  { code: "GNS-0031", label: "Closing Roll Call · Sampai Akhir", time: "20:55 WIB" },
];

/**
 * Purely decorative visual showcase for the Login split-screen right panel.
 * Marked `aria-hidden="true"` so assistive technologies stay focused on the login form.
 */
export function LoginShowcase() {
  return (
    <div
      aria-hidden="true"
      className="relative flex h-full min-h-dvh flex-col justify-between overflow-hidden bg-gradient-to-br from-[#13383C] via-[#1A555B] to-[#1F7A80] p-8 text-white xl:p-12"
    >
      {/* Architectural Grid & Ambient Cyan/Teal Glows */}
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            "radial-gradient(circle at 1px 1px, rgba(227, 253, 253, 0.45) 1px, transparent 0)",
          backgroundSize: "28px 28px",
        }}
      />
      <div className="pointer-events-none absolute -top-24 -right-24 h-80 w-80 rounded-full bg-[#71C9CE]/30 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-28 -left-20 h-96 w-96 rounded-full bg-[#A6E3E9]/20 blur-3xl" />
      <div className="pointer-events-none absolute top-1/2 left-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#399FA5]/25 blur-3xl" />

      {/* Top Tag Pill */}
      <div className="relative z-10 flex items-center justify-between gap-4">
        <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-xs font-medium text-[#E3FDFD] backdrop-blur-md">
          <Sparkles className="h-3.5 w-3.5 text-[#A6E3E9]" />
          <span>Next-Gen Attendance Platform</span>
        </div>
        <div className="inline-flex items-center gap-1.5 rounded-full border border-[#71C9CE]/35 bg-[#0F2C30]/50 px-3 py-1 text-[11px] font-medium text-[#CBF1F5] backdrop-blur-md">
          <span className="h-1.5 w-1.5 rounded-full bg-[#71C9CE] motion-safe:animate-pulse" />
          <span>Real-Time Cloud Sync</span>
        </div>
      </div>

      {/* Center Stage: Glassmorphism Attendance Dashboard Preview */}
      <div className="relative z-10 mx-auto my-8 w-full max-w-xl">
        {/* Floating Top-Right Glass Chip */}
        <div className="mb-3 flex justify-end">
          <div className="inline-flex items-center gap-2.5 rounded-xl border border-white/25 bg-white/14 px-3.5 py-2 shadow-lg backdrop-blur-md">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E3FDFD]/20 text-[#E3FDFD]">
              <QrCode className="h-4 w-4" />
            </span>
            <div className="leading-tight">
              <p className="text-xs font-semibold text-white">QR Token Verification</p>
              <p className="text-[11px] text-[#CBF1F5]/90">Validasi server &amp; anti-duplikat</p>
            </div>
          </div>
        </div>

        {/* Main Frosted Glass Dashboard Card */}
        <div className="rounded-2xl border border-white/35 bg-white/95 p-5 text-[#243B3D] shadow-2xl backdrop-blur-xl xl:p-6">
          {/* Mock Window Header */}
          <div className="flex items-center justify-between gap-3 border-b border-[#DCE9EA] pb-3.5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E3FDFD] text-[#1F7A80] ring-1 ring-inset ring-[#A6E3E9]">
                <Activity className="h-4 w-4" />
              </span>
              <div>
                <p className="text-xs font-semibold text-[#243B3D]">Live Session Overview</p>
                <p className="text-[11px] text-[#586C6F]">Pengajian Rutin · 19:00–21:00 WIB</p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#E7F6EE] px-2.5 py-0.5 text-[11px] font-medium text-[#18794E]">
              <Radio className="h-3 w-3" />
              <span>Berlangsung</span>
            </span>
          </div>

          {/* 3 Compact KPI Tiles */}
          <div className="mt-4 grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-[#DCE9EA] bg-[#F5FCFC] p-3">
              <p className="text-[11px] font-medium text-[#586C6F]">Attendance Rate</p>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="text-lg font-semibold tracking-tight text-[#1F7A80] tabular-nums">
                  94.2%
                </span>
                <span className="rounded bg-[#E3FDFD] px-1.5 py-0.5 text-[10px] font-medium text-[#1B656A]">
                  +6.4%
                </span>
              </div>
            </div>
            <div className="rounded-xl border border-[#DCE9EA] bg-[#F5FCFC] p-3">
              <p className="text-[11px] font-medium text-[#586C6F]">Peserta Hadir</p>
              <p className="mt-1 text-lg font-semibold tracking-tight text-[#243B3D] tabular-nums">
                49<span className="text-xs font-normal text-[#586C6F]">/52</span>
              </p>
            </div>
            <div className="rounded-xl border border-[#DCE9EA] bg-[#F5FCFC] p-3">
              <p className="text-[11px] font-medium text-[#586C6F]">Roll Call</p>
              <p className="mt-1 text-lg font-semibold tracking-tight text-[#243B3D] tabular-nums">
                46<span className="text-xs font-normal text-[#18794E]"> OK</span>
              </p>
            </div>
          </div>

          {/* Mini Bar Trend + Live Feed Split */}
          <div className="mt-4 grid grid-cols-12 gap-3">
            {/* 6-Month Participation Spark Chart */}
            <div className="col-span-5 rounded-xl border border-[#DCE9EA] bg-white p-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#243B3D]">Tren Partisipasi</span>
                <BarChart3 className="h-3.5 w-3.5 text-[#399FA5]" />
              </div>
              <div className="mt-3 grid h-24 grid-cols-6 items-end gap-1.5">
                {PREVIEW_BARS.map((bar) => (
                  <div
                    key={bar.label}
                    className="flex h-full flex-col items-center justify-end gap-1"
                  >
                    <div className="flex h-full w-full items-end rounded bg-[#EEF7F7] p-0.5">
                      <div
                        className={
                          bar.active
                            ? "w-full rounded-xs bg-gradient-to-t from-[#1F7A80] to-[#71C9CE]"
                            : "w-full rounded-xs bg-[#A6E3E9]"
                        }
                        style={{ height: `${bar.pct}%` }}
                      />
                    </div>
                    <span className="text-[9px] font-medium text-[#586C6F]">{bar.label}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Recent Verified Check-Ins */}
            <div className="col-span-7 rounded-xl border border-[#DCE9EA] bg-white p-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#243B3D]">Aktivitas Terbaru</span>
                <span className="text-[10px] font-medium text-[#399FA5]">PostgreSQL Live</span>
              </div>
              <div className="mt-2.5 space-y-2">
                {PREVIEW_CHECKINS.map((row) => (
                  <div
                    key={row.code}
                    className="flex items-center justify-between gap-2 rounded-lg bg-[#F5FCFC] px-2.5 py-1.5"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#18794E]" />
                      <div className="min-w-0">
                        <p className="truncate font-mono text-[11px] font-semibold text-[#243B3D]">
                          {row.code}
                        </p>
                        <p className="truncate text-[10px] text-[#586C6F]">{row.label}</p>
                      </div>
                    </div>
                    <span className="shrink-0 text-[10px] text-[#586C6F] tabular-nums">
                      {row.time}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Floating Bottom-Left Glass Chip */}
        <div className="mt-3 flex justify-start">
          <div className="inline-flex items-center gap-2.5 rounded-xl border border-white/25 bg-white/14 px-3.5 py-2 shadow-lg backdrop-blur-md">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E3FDFD]/20 text-[#E3FDFD]">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <div className="leading-tight">
              <p className="text-xs font-semibold text-white">Role-Based &amp; Audited</p>
              <p className="text-[11px] text-[#CBF1F5]/90">
                Admin &amp; Panitia · Append-only Audit Log
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Editorial Tagline & Capabilities */}
      <div className="relative z-10 space-y-3 border-t border-white/15 pt-5">
        <p className="text-lg font-semibold tracking-tight text-white xl:text-xl">
          Track Attendance. Manage Sessions. Understand Participation.
        </p>
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#E3FDFD]/90">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 backdrop-blur-xs">
            <QrCode className="h-3.5 w-3.5 text-[#A6E3E9]" />
            <span>QR &amp; Manual Check-In</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 backdrop-blur-xs">
            <ClipboardCheck className="h-3.5 w-3.5 text-[#A6E3E9]" />
            <span>Closing Roll Call</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 backdrop-blur-xs">
            <BarChart3 className="h-3.5 w-3.5 text-[#A6E3E9]" />
            <span>Monthly Recap &amp; Export</span>
          </span>
        </div>
      </div>
    </div>
  );
}
