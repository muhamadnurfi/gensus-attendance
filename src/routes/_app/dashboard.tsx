import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  QrCode,
  UserCheck,
  UserCog,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { EcoAvatarChip, EcoCardHeader } from "@/components/shared/eco-table";
import { PageHeader } from "@/components/shared/page-header";
import {
  AttendanceStatusBadge,
  SessionStatusBadge,
  StayedUntilEndBadge,
} from "@/components/shared/status-badges";
import { Button } from "@/components/ui/button";
import { formatDateDdMmYyyy, formatSessionTimeRange } from "@/lib/format-date";
import { useLiveSync } from "@/lib/hooks/use-live-sync";
import { getDashboardDataFn, type RoleDashboardPayload } from "@/lib/server/dashboard.functions";
import { cn } from "@/lib/utils";
import { formatAttendanceRate } from "@/modules/reports/metrics";
import type {
  AdminDashboardData,
  DashboardSessionSnapshot,
  PanitiaDashboardData,
} from "@/modules/reports/types";

export const Route = createFileRoute("/_app/dashboard")({
  loader: async () => getDashboardDataFn(),
  component: DashboardPage,
});

function DashboardPage() {
  const initialPayload = Route.useLoaderData();
  const { actor } = Route.useRouteContext();
  const [payload, setPayload] = useState<RoleDashboardPayload>(initialPayload);

  useEffect(() => {
    setPayload(initialPayload);
  }, [initialPayload]);

  useLiveSync({
    enabled: true,
    intervalMs: 6_000,
    onSync: async () => {
      const fresh = await getDashboardDataFn();
      setPayload(fresh);
    },
  });

  return (
    <div className="min-w-0 overflow-x-clip">
      {payload.role === "admin" ? (
        <AdminDashboardView actorName={actor.fullName} data={payload.data} />
      ) : (
        <PanitiaDashboardView actorName={actor.fullName} data={payload.data} />
      )}
    </div>
  );
}

function MetricCard({
  label,
  value,
  hint,
  icon: Icon,
  to,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: typeof Users;
  to?: "/participants" | "/committees" | "/sessions" | "/recap";
}) {
  const cardBody = (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0 flex-1">
        <p className="eco-mono-label text-xs font-medium text-muted-foreground">{label}</p>
        <p className="eco-metric-value mt-2 text-2xl font-semibold tracking-tight text-foreground tabular-nums sm:text-[1.75rem]">
          {value}
        </p>
        {hint ? (
          <p className="mt-1.5 break-words text-xs leading-relaxed text-muted-foreground">{hint}</p>
        ) : null}
      </div>
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-primary ring-1 ring-inset ring-brand-mid/60 sm:h-9 sm:w-9">
        <Icon className="h-4 w-4" aria-hidden="true" />
      </div>
    </div>
  );

  if (to) {
    return (
      <Link
        to={to}
        className="eco-surface block min-h-[44px] rounded-xl border border-border bg-card p-4 shadow-2xs transition-colors hover:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-5"
      >
        {cardBody}
      </Link>
    );
  }

  return (
    <div className="eco-surface rounded-xl border border-border bg-card p-4 shadow-2xs sm:p-5">
      {cardBody}
    </div>
  );
}

function SessionHighlightCard({
  title,
  session,
  emptyText,
  className,
}: {
  title: string;
  session: DashboardSessionSnapshot | null;
  emptyText: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "eco-surface flex min-w-0 flex-col justify-between rounded-xl border border-border bg-card p-4 shadow-2xs sm:p-5",
        className,
      )}
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="eco-mono-label text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {title}
          </p>
          {session ? <SessionStatusBadge status={session.status} /> : null}
        </div>
        {session ? (
          <div className="mt-3 space-y-1.5">
            <h3 className="break-words text-base font-semibold text-foreground">
              {session.sessionName}
            </h3>
            <p className="eco-mono-label text-xs text-muted-foreground tabular-nums sm:text-sm">
              {formatDateDdMmYyyy(session.sessionDate)} ·{" "}
              {formatSessionTimeRange(session.startTime, session.endTime)}
            </p>
            <p className="text-xs text-muted-foreground tabular-nums">
              Present {session.present}/{session.totalParticipants} (
              {formatAttendanceRate(session.attendanceRate)})
            </p>
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">{emptyText}</p>
        )}
      </div>

      {session ? (
        <div className="mt-4">
          <Link
            to="/sessions/$sessionId"
            params={{ sessionId: session.id }}
            className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-primary hover:underline sm:min-h-8"
          >
            <span>Lihat detail session</span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        </div>
      ) : null}
    </div>
  );
}

function AdminDashboardView({ actorName, data }: { actorName: string; data: AdminDashboardData }) {
  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="eco-reveal">
        <PageHeader
          eyebrow="Dashboard Admin"
          title="Ringkasan Kehadiran GENSUS"
          description={`Masuk sebagai ${actorName}. Data dihitung langsung dari PostgreSQL.`}
          actions={
            <Link to="/sessions" className="shrink-0">
              <Button>
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
                <span>Kelola Session</span>
              </Button>
            </Link>
          }
        />
      </div>

      {/* Primary Totals (DESIGN.md 7.1 — actionable links to underlying records) */}
      <section
        aria-label="Statistik utama"
        className="eco-reveal eco-reveal-delay-1 grid grid-cols-1 gap-3.5 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4"
      >
        <MetricCard
          label="Total Participant"
          value={data.totals.participants}
          hint={`${data.totals.activeParticipants} Participant aktif`}
          icon={Users}
          to="/participants"
        />
        <MetricCard
          label="Total Committee"
          value={data.totals.committees}
          hint="Petugas Panitia terdaftar"
          icon={UserCog}
          to="/committees"
        />
        <MetricCard
          label="Total Session"
          value={data.totals.sessions}
          hint={`${data.currentPeriod.completedSessions} selesai bulan ${data.currentPeriod.monthLabel}`}
          icon={CalendarDays}
          to="/sessions"
        />
        <MetricCard
          label={`Attendance Rate (${data.currentPeriod.monthLabel})`}
          value={formatAttendanceRate(data.currentPeriod.attendanceRate)}
          hint={`Present ${data.currentPeriod.present} · Sick ${data.currentPeriod.sick} · Excused ${data.currentPeriod.excused} · Absent ${data.currentPeriod.absent}`}
          icon={CheckCircle2}
          to="/recap"
        />
      </section>

      {/* Session Highlights */}
      <section
        aria-label="Status Session"
        className="eco-reveal eco-reveal-delay-2 grid grid-cols-1 gap-3.5 sm:gap-4 md:grid-cols-2 lg:grid-cols-3"
      >
        <SessionHighlightCard
          title="Sedang Berlangsung"
          session={data.ongoingSession}
          emptyText="Tidak ada Session yang sedang berlangsung saat ini."
        />
        <SessionHighlightCard
          title="Session Berikutnya"
          session={data.nextScheduledSession}
          emptyText="Belum ada Session terjadwal berikutnya."
        />
        <SessionHighlightCard
          title="Session Terakhir Selesai"
          session={data.latestCompletedSession}
          emptyText="Belum ada Session berstatus selesai."
          className="md:col-span-2 lg:col-span-1"
        />
      </section>

      {/* Monthly Chart + Recent Activity */}
      <div className="eco-reveal eco-reveal-delay-3 grid grid-cols-1 gap-5 sm:gap-6 lg:grid-cols-5">
        <section className="eco-surface min-w-0 rounded-xl border border-border bg-card p-4 sm:p-6 lg:col-span-3">
          <EcoCardHeader
            title="Kehadiran Bulanan"
            description="6 bulan terakhir · hanya menghitung Session Selesai."
            stats={[
              {
                value: formatAttendanceRate(data.currentPeriod.attendanceRate),
                label: `Rate ${data.currentPeriod.monthLabel}`,
              },
              {
                value: data.currentPeriod.completedSessions,
                label: "Session selesai",
              },
            ]}
          />

          <div className="mt-5 max-w-full overflow-x-auto pb-1 sm:mt-6">
            <div className="grid min-w-[336px] grid-cols-6 items-end gap-2 pt-4 sm:min-w-0 sm:gap-3">
              {data.monthlyChart.map((point) => {
                const heightPercent = point.attendanceRate ?? 0;
                return (
                  <div key={point.monthKey} className="flex min-w-0 flex-col items-center gap-2">
                    <span className="eco-mono-label whitespace-nowrap text-[11px] font-medium text-foreground tabular-nums sm:text-xs">
                      {formatAttendanceRate(point.attendanceRate)}
                    </span>
                    <div className="flex h-32 w-full max-w-11 items-end rounded-xl bg-secondary p-1 sm:h-36 sm:max-w-12">
                      <div
                        role="img"
                        className="w-full rounded-lg bg-brand-strong transition-colors hover:bg-primary-hover"
                        style={{
                          height: `${Math.max(heightPercent, point.completedSessions > 0 ? 6 : 0)}%`,
                        }}
                        aria-label={`${point.label}: ${formatAttendanceRate(point.attendanceRate)}`}
                      />
                    </div>
                    <span className="eco-mono-label text-center text-[10px] leading-tight text-muted-foreground sm:text-[11px]">
                      {point.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section className="eco-surface min-w-0 rounded-xl border border-border bg-card p-4 sm:p-6 lg:col-span-2">
          <EcoCardHeader
            title="Aktivitas Terbaru"
            description="Catatan kehadiran peserta terkini."
          />
          {data.recentActivity.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">Belum ada catatan kehadiran.</p>
          ) : (
            <ul className="mt-4 space-y-2">
              {data.recentActivity.slice(0, 6).map((item) => (
                <li
                  key={item.attendanceId}
                  className="eco-pill-row flex items-center justify-between gap-3 px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <EcoAvatarChip name={item.participantName} className="h-9 w-9 text-[11px]" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-foreground">
                        {item.participantName}
                      </p>
                      <p className="eco-mono-label truncate text-xs text-muted-foreground">
                        {item.participantId} · {item.sessionName}
                      </p>
                    </div>
                  </div>
                  <AttendanceStatusBadge status={item.attendanceStatus} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function PanitiaDashboardView({
  actorName,
  data,
}: {
  actorName: string;
  data: PanitiaDashboardData;
}) {
  const session = data.activeSession;

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="eco-reveal">
        <PageHeader
          eyebrow="Dashboard Panitia"
          title={`Halo, ${actorName}`}
          description="Pantau Session berlangsung dan akses cepat operasional absensi."
          actions={
            <Link to="/sessions" className="shrink-0">
              <Button>
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
                <span>Buka Daftar Session</span>
              </Button>
            </Link>
          }
        />
      </div>

      {/* Active Session Panel */}
      <section className="eco-surface eco-reveal eco-reveal-delay-1 rounded-xl border border-border bg-card p-4 shadow-2xs sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="eco-mono-label text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Session Aktif
              </p>
              {session ? <SessionStatusBadge status={session.status} /> : null}
            </div>
            {session ? (
              <>
                <h2 className="mt-2 break-words text-lg font-semibold text-foreground sm:text-xl">
                  {session.sessionName}
                </h2>
                <p className="eco-mono-label mt-1 text-xs text-muted-foreground tabular-nums sm:text-sm">
                  {formatDateDdMmYyyy(session.sessionDate)} ·{" "}
                  {formatSessionTimeRange(session.startTime, session.endTime)}
                </p>
              </>
            ) : (
              <>
                <h2 className="mt-2 text-lg font-semibold text-foreground">
                  Belum ada Session yang berlangsung
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {data.upcomingSession
                    ? `Session terjadwal berikutnya: ${data.upcomingSession.sessionName} (${formatDateDdMmYyyy(data.upcomingSession.sessionDate)}).`
                    : "Buat atau mulai Session dari halaman Sessions untuk memulai absensi."}
                </p>
              </>
            )}
          </div>

          {session ? (
            <Link
              to="/sessions/$sessionId"
              params={{ sessionId: session.id }}
              className="w-full sm:w-auto"
            >
              <Button className="w-full sm:w-auto">
                <span>Buka Detail Session</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </Link>
          ) : null}
        </div>

        {session ? (
          <div className="mt-5 grid grid-cols-2 gap-2.5 sm:mt-6 sm:gap-3 lg:grid-cols-6">
            <div className="eco-inner-tile rounded-lg bg-muted/70 p-3 sm:p-3.5">
              <p className="eco-mono-label text-xs text-muted-foreground">Terdaftar</p>
              <p className="eco-metric-value mt-1 text-xl font-semibold tabular-nums">
                {session.totalParticipants}
              </p>
            </div>
            <div className="eco-inner-tile rounded-lg bg-status-positive-bg p-3 sm:p-3.5">
              <p className="eco-mono-label text-xs text-status-positive-fg">Present</p>
              <p className="eco-metric-value mt-1 text-xl font-semibold text-status-positive-fg tabular-nums">
                {session.present}
              </p>
            </div>
            <div className="eco-inner-tile rounded-lg bg-status-warning-bg p-3 sm:p-3.5">
              <p className="eco-mono-label text-xs text-status-warning-fg">Sick</p>
              <p className="eco-metric-value mt-1 text-xl font-semibold text-status-warning-fg tabular-nums">
                {session.sick}
              </p>
            </div>
            <div className="eco-inner-tile rounded-lg bg-status-info-bg p-3 sm:p-3.5">
              <p className="eco-mono-label text-xs text-status-info-fg">Excused</p>
              <p className="eco-metric-value mt-1 text-xl font-semibold text-status-info-fg tabular-nums">
                {session.excused}
              </p>
            </div>
            <div className="eco-inner-tile rounded-lg bg-status-danger-bg p-3 sm:p-3.5">
              <p className="eco-mono-label text-xs text-status-danger-fg">Absent</p>
              <p className="eco-metric-value mt-1 text-xl font-semibold text-status-danger-fg tabular-nums">
                {session.absent}
              </p>
            </div>
            <div className="eco-inner-tile rounded-lg bg-muted/70 p-3 sm:p-3.5">
              <p className="eco-mono-label text-xs text-muted-foreground">Rate Sementara</p>
              <p className="eco-metric-value mt-1 text-xl font-semibold tabular-nums">
                {formatAttendanceRate(session.attendanceRate)}
              </p>
            </div>
          </div>
        ) : null}
      </section>

      {/* Quick Actions (PRD 8.2) */}
      <section aria-label="Aksi cepat Panitia" className="eco-reveal eco-reveal-delay-2">
        <h2 className="eco-display mb-3 text-base font-medium text-foreground sm:text-lg">
          Quick Actions
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {session ? (
            <Link
              to="/sessions/$sessionId"
              params={{ sessionId: session.id }}
              search={{ tab: "attendance", scan: "1" }}
              className="eco-surface flex min-h-[60px] items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-brand hover:bg-brand-soft/40"
            >
              <QrCode className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">Scan QR</p>
                <p className="text-xs text-muted-foreground">Pindai QR peserta sekarang</p>
              </div>
            </Link>
          ) : (
            <Link
              to="/sessions"
              className="eco-surface flex min-h-[60px] items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-brand hover:bg-brand-soft/40"
            >
              <QrCode className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">Scan QR</p>
                <p className="text-xs text-muted-foreground">Mulai Session untuk memindai QR</p>
              </div>
            </Link>
          )}
          {session ? (
            <Link
              to="/sessions/$sessionId"
              params={{ sessionId: session.id }}
              search={{ tab: "attendance" }}
              className="eco-surface flex min-h-[60px] items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-brand hover:bg-brand-soft/40"
            >
              <UserCheck className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">Manual Attendance</p>
                <p className="text-xs text-muted-foreground">Catat langsung di Detail Session</p>
              </div>
            </Link>
          ) : (
            <Link
              to="/sessions"
              className="eco-surface flex min-h-[60px] items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-brand hover:bg-brand-soft/40"
            >
              <UserCheck className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">Manual Attendance</p>
                <p className="text-xs text-muted-foreground">Pilih Session berlangsung</p>
              </div>
            </Link>
          )}
          <Link
            to="/participants"
            className="eco-surface flex min-h-[60px] items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-brand hover:bg-brand-soft/40"
          >
            <Users className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground">Participant List</p>
              <p className="text-xs text-muted-foreground">Cari & lihat daftar peserta</p>
            </div>
          </Link>
          {session ? (
            <Link
              to="/sessions/$sessionId"
              params={{ sessionId: session.id }}
              search={{ tab: "rollcall" }}
              className="eco-surface flex min-h-[60px] items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-brand hover:bg-brand-soft/40"
            >
              <ClipboardCheck className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">Closing Roll Call</p>
                <p className="text-xs text-muted-foreground">Konfirmasi peserta sampai akhir</p>
              </div>
            </Link>
          ) : (
            <Link
              to="/sessions"
              className="eco-surface flex min-h-[60px] items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-brand hover:bg-brand-soft/40"
            >
              <ClipboardCheck className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">Closing Roll Call</p>
                <p className="text-xs text-muted-foreground">Konfirmasi akhir Session</p>
              </div>
            </Link>
          )}
        </div>
      </section>

      {/* Recent Activity */}
      <section className="eco-surface eco-reveal eco-reveal-delay-3 rounded-xl border border-border bg-card p-4 sm:p-6">
        <EcoCardHeader
          title="Aktivitas Attendance Terbaru"
          description="Pencatatan kehadiran terbaru di seluruh sesi."
          stats={[
            {
              value: data.recentActivity.length,
              label: "Catatan terbaru",
            },
          ]}
        />
        {data.recentActivity.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">Belum ada aktivitas attendance.</p>
        ) : (
          <ul className="mt-4 space-y-2">
            {data.recentActivity.slice(0, 8).map((item) => (
              <li
                key={item.attendanceId}
                className="eco-pill-row flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <EcoAvatarChip name={item.participantName} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {item.participantName}{" "}
                      <span className="eco-mono-label font-mono text-xs font-normal text-muted-foreground">
                        ({item.participantId})
                      </span>
                    </p>
                    <p className="truncate text-xs text-muted-foreground">{item.sessionName}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <AttendanceStatusBadge status={item.attendanceStatus} />
                  {item.attendanceStatus === "present" ? (
                    <StayedUntilEndBadge value={item.stayedUntilEnd} />
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
