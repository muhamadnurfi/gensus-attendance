import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  QrCode,
  UserCheck,
  UserCog,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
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

  if (payload.role === "admin") {
    return <AdminDashboardView actorName={actor.fullName} data={payload.data} />;
  }

  return <PanitiaDashboardView actorName={actor.fullName} data={payload.data} />;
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
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground tabular-nums">
          {value}
        </p>
        {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-primary ring-1 ring-inset ring-brand-mid/60">
        <Icon className="h-4 w-4" aria-hidden="true" />
      </div>
    </div>
  );

  if (to) {
    return (
      <Link
        to={to}
        className="block rounded-xl border border-border bg-card p-5 shadow-2xs transition-colors hover:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {cardBody}
      </Link>
    );
  }

  return <div className="rounded-xl border border-border bg-card p-5 shadow-2xs">{cardBody}</div>;
}

function SessionHighlightCard({
  title,
  session,
  emptyText,
}: {
  title: string;
  session: DashboardSessionSnapshot | null;
  emptyText: string;
}) {
  return (
    <div className="flex flex-col justify-between rounded-xl border border-border bg-card p-5 shadow-2xs">
      <div>
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {title}
          </p>
          {session ? <SessionStatusBadge status={session.status} /> : null}
        </div>
        {session ? (
          <div className="mt-3 space-y-1.5">
            <h3 className="text-base font-semibold text-foreground">{session.sessionName}</h3>
            <p className="text-sm text-muted-foreground tabular-nums">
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
            className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
          >
            <span>Lihat detail session</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      ) : null}
    </div>
  );
}

function AdminDashboardView({ actorName, data }: { actorName: string; data: AdminDashboardData }) {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Dashboard Admin"
        title="Ringkasan Kehadiran GENSUS"
        description={`Masuk sebagai ${actorName}. Data dihitung langsung dari PostgreSQL.`}
        actions={
          <Link to="/sessions">
            <Button>
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
              <span>Kelola Session</span>
            </Button>
          </Link>
        }
      />

      {/* Primary Totals (DESIGN.md 7.1 — actionable links to underlying records) */}
      <section aria-label="Statistik utama" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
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
      <section aria-label="Status Session" className="grid gap-4 lg:grid-cols-3">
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
        />
      </section>

      {/* Monthly Chart + Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-5">
        <section className="rounded-xl border border-border bg-card p-6 shadow-2xs lg:col-span-3">
          <h2 className="text-base font-semibold text-foreground">
            Grafik Kehadiran Bulanan (6 Bulan Terakhir)
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Hanya menghitung Session berstatus Selesai. Session Dibatalkan tidak dihitung.
          </p>

          <div className="mt-6 grid grid-cols-6 items-end gap-3 pt-4">
            {data.monthlyChart.map((point) => {
              const heightPercent = point.attendanceRate ?? 0;
              return (
                <div key={point.monthKey} className="flex flex-col items-center gap-2">
                  <span className="text-xs font-medium text-foreground tabular-nums">
                    {formatAttendanceRate(point.attendanceRate)}
                  </span>
                  <div className="flex h-36 w-full max-w-12 items-end rounded-md bg-muted/80 p-1">
                    <div
                      role="img"
                      className="w-full rounded-sm bg-brand-strong transition-colors hover:bg-primary"
                      style={{
                        height: `${Math.max(heightPercent, point.completedSessions > 0 ? 6 : 0)}%`,
                      }}
                      aria-label={`${point.label}: ${formatAttendanceRate(point.attendanceRate)}`}
                    />
                  </div>
                  <span className="text-center text-[11px] text-muted-foreground">
                    {point.label}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-xl border border-border bg-card p-6 shadow-2xs lg:col-span-2">
          <h2 className="text-base font-semibold text-foreground">Aktivitas Attendance Terbaru</h2>
          {data.recentActivity.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">Belum ada catatan kehadiran.</p>
          ) : (
            <ul className="mt-4 divide-y divide-border">
              {data.recentActivity.slice(0, 6).map((item) => (
                <li
                  key={item.attendanceId}
                  className="flex items-center justify-between gap-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      {item.participantName}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {item.participantId} · {item.sessionName}
                    </p>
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
    <div className="space-y-6">
      <PageHeader
        eyebrow="Dashboard Panitia"
        title={`Halo, ${actorName}`}
        description="Pantau Session berlangsung dan akses cepat operasional absensi."
        actions={
          <Link to="/sessions">
            <Button>
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
              <span>Buka Daftar Session</span>
            </Button>
          </Link>
        }
      />

      {/* Active Session Panel */}
      <section className="rounded-xl border border-border bg-card p-6 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Session Aktif
              </p>
              {session ? <SessionStatusBadge status={session.status} /> : null}
            </div>
            {session ? (
              <>
                <h2 className="mt-2 text-xl font-semibold text-foreground">
                  {session.sessionName}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground tabular-nums">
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
            <Link to="/sessions/$sessionId" params={{ sessionId: session.id }}>
              <Button>
                <span>Buka Detail Session</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </Link>
          ) : null}
        </div>

        {session ? (
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div className="rounded-lg bg-muted/50 p-3.5">
              <p className="text-xs text-muted-foreground">Terdaftar</p>
              <p className="mt-1 text-xl font-semibold tabular-nums">{session.totalParticipants}</p>
            </div>
            <div className="rounded-lg bg-status-positive-bg/60 p-3.5">
              <p className="text-xs text-status-positive-fg">Present</p>
              <p className="mt-1 text-xl font-semibold text-status-positive-fg tabular-nums">
                {session.present}
              </p>
            </div>
            <div className="rounded-lg bg-status-warning-bg/60 p-3.5">
              <p className="text-xs text-status-warning-fg">Sick</p>
              <p className="mt-1 text-xl font-semibold text-status-warning-fg tabular-nums">
                {session.sick}
              </p>
            </div>
            <div className="rounded-lg bg-status-info-bg/60 p-3.5">
              <p className="text-xs text-status-info-fg">Excused</p>
              <p className="mt-1 text-xl font-semibold text-status-info-fg tabular-nums">
                {session.excused}
              </p>
            </div>
            <div className="rounded-lg bg-status-danger-bg/60 p-3.5">
              <p className="text-xs text-status-danger-fg">Absent</p>
              <p className="mt-1 text-xl font-semibold text-status-danger-fg tabular-nums">
                {session.absent}
              </p>
            </div>
            <div className="rounded-lg bg-muted/50 p-3.5">
              <p className="text-xs text-muted-foreground">Rate Sementara</p>
              <p className="mt-1 text-xl font-semibold tabular-nums">
                {formatAttendanceRate(session.attendanceRate)}
              </p>
            </div>
          </div>
        ) : null}
      </section>

      {/* Quick Actions (PRD 8.2) */}
      <section aria-label="Aksi cepat Panitia">
        <h2 className="mb-3 text-base font-semibold text-foreground">Quick Actions</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {session ? (
            <Link
              to="/sessions/$sessionId"
              params={{ sessionId: session.id }}
              search={{ tab: "attendance", scan: "1" }}
              className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-brand hover:bg-brand-soft/40"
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
              className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-brand hover:bg-brand-soft/40"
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
              className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-brand hover:bg-brand-soft/40"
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
              className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-brand hover:bg-brand-soft/40"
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
            className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:bg-muted/50"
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
              className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-brand hover:bg-brand-soft/40"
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
              className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-brand hover:bg-brand-soft/40"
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
      <section className="rounded-xl border border-border bg-card p-6 shadow-2xs">
        <div className="flex items-center gap-2">
          <CalendarClock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <h2 className="text-base font-semibold text-foreground">Aktivitas Attendance Terbaru</h2>
        </div>
        {data.recentActivity.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">Belum ada aktivitas attendance.</p>
        ) : (
          <ul className="mt-4 divide-y divide-border">
            {data.recentActivity.slice(0, 8).map((item) => (
              <li
                key={item.attendanceId}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">
                    {item.participantName}{" "}
                    <span className="font-mono text-xs text-muted-foreground">
                      ({item.participantId})
                    </span>
                  </p>
                  <p className="truncate text-xs text-muted-foreground">{item.sessionName}</p>
                </div>
                <div className="flex items-center gap-2">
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
