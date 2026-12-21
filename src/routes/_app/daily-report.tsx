import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Calendar,
  Check,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  HelpCircle,
  Loader2,
  LogOut,
  Printer,
  RotateCcw,
  Search,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { AttendanceStatusBadge, SessionStatusBadge } from "@/components/shared/status-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { AttendanceStatus } from "@/lib/db/schema";
import {
  exportDailyReportCsv,
  exportDailyReportExcel,
  exportDailyReportPdf,
} from "@/lib/export/daily-report-export";
import { formatDateDdMmYyyy, formatGroupDisplay, formatSessionTimeRange } from "@/lib/format-date";
import { getDailyReportFn } from "@/lib/server/reports.functions";
import { hasPermission } from "@/modules/auth-access/permissions";
import { filterDailyReportResult, formatAttendanceRate } from "@/modules/reports/metrics";
import type { DailyReportActiveFilters, DailyReportResult } from "@/modules/reports/types";

interface DailyReportSearch {
  date?: string;
  sessionId?: string;
}

export const Route = createFileRoute("/_app/daily-report")({
  validateSearch: (raw: Record<string, unknown>): DailyReportSearch => ({
    date:
      typeof raw.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : undefined,
    sessionId:
      typeof raw.sessionId === "string" && raw.sessionId.length > 0 ? raw.sessionId : undefined,
  }),
  loaderDeps: ({ search }) => ({ date: search.date, sessionId: search.sessionId }),
  loader: async ({ deps }) =>
    getDailyReportFn({
      data: {
        date: deps.date,
        sessionId: deps.sessionId,
      },
    }),
  component: DailyReportPage,
});

function DailyStayedBadge({
  attendanceStatus,
  stayedUntilEnd,
}: {
  attendanceStatus: AttendanceStatus;
  stayedUntilEnd: boolean | null;
}) {
  if (attendanceStatus !== "present") {
    return <span className="text-xs text-muted-foreground">—</span>;
  }
  if (stayedUntilEnd === true) {
    return (
      <Badge tone="positive">
        <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>Ya</span>
      </Badge>
    );
  }
  if (stayedUntilEnd === false) {
    return (
      <Badge tone="warning">
        <LogOut className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>Tidak</span>
      </Badge>
    );
  }
  return (
    <Badge tone="neutral">
      <HelpCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>Belum Dikonfirmasi</span>
    </Badge>
  );
}

function makeDailyReportCacheKey(date: string, sessionId: string): string {
  return `${date}::${sessionId || "default"}`;
}

function DailyReportPage() {
  const initialData = Route.useLoaderData();
  const { actor } = Route.useRouteContext();
  const canExport = hasPermission(actor.role, "report:export");

  const [baseReport, setBaseReport] = useState<DailyReportResult>(initialData);
  const [selectedDate, setSelectedDate] = useState(initialData.date);
  const [selectedSessionId, setSelectedSessionId] = useState(initialData.selectedSession?.id ?? "");
  const [participantSearch, setParticipantSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState("");
  const [villageFilter, setVillageFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | AttendanceStatus>("");
  const [isLoading, setIsLoading] = useState(false);
  const [exporting, setExporting] = useState<"excel" | "pdf" | "csv" | null>(null);

  const reportCacheRef = useRef<Map<string, DailyReportResult>>(
    new Map([
      [
        makeDailyReportCacheKey(initialData.date, initialData.selectedSession?.id ?? ""),
        initialData,
      ],
    ]),
  );

  useEffect(() => {
    const key = makeDailyReportCacheKey(initialData.date, initialData.selectedSession?.id ?? "");
    reportCacheRef.current.set(key, initialData);
    setBaseReport(initialData);
    setSelectedDate(initialData.date);
    setSelectedSessionId(initialData.selectedSession?.id ?? "");
  }, [initialData]);

  async function loadDateOrSession(nextDate: string, nextSessionId = "") {
    if (!nextDate) return;
    setSelectedDate(nextDate);
    setSelectedSessionId(nextSessionId);

    const key = makeDailyReportCacheKey(nextDate, nextSessionId);
    const cached = reportCacheRef.current.get(key);
    if (cached) {
      setBaseReport(cached);
      setSelectedSessionId(cached.selectedSession?.id ?? "");
      return;
    }

    setIsLoading(true);
    try {
      const fresh = await getDailyReportFn({
        data: {
          date: nextDate,
          sessionId: nextSessionId || undefined,
        },
      });
      reportCacheRef.current.set(key, fresh);
      if (fresh.selectedSession?.id) {
        reportCacheRef.current.set(
          makeDailyReportCacheKey(fresh.date, fresh.selectedSession.id),
          fresh,
        );
      }
      setBaseReport(fresh);
      setSelectedSessionId(fresh.selectedSession?.id ?? "");
    } finally {
      setIsLoading(false);
    }
  }

  const activeFilters = useMemo<DailyReportActiveFilters>(
    () => ({
      participantSearch,
      group: groupFilter || undefined,
      village: villageFilter || undefined,
      attendanceStatus: statusFilter || undefined,
    }),
    [participantSearch, groupFilter, villageFilter, statusFilter],
  );

  // Instant 0 ms client-side filtering using shared reporting logic (keeps KPIs, table, and exports in sync)
  const report = useMemo<DailyReportResult>(
    () => filterDailyReportResult(baseReport, activeFilters),
    [baseReport, activeFilters],
  );

  const hasActiveFilters = Boolean(
    participantSearch || groupFilter || villageFilter || statusFilter,
  );
  const canDownloadNow = Boolean(report.selectedSession && report.rows.length > 0);

  async function handleExportExcel() {
    if (exporting || !canDownloadNow) return;
    setExporting("excel");
    try {
      await exportDailyReportExcel(report, activeFilters);
    } finally {
      setExporting(null);
    }
  }

  async function handleExportPdf() {
    if (exporting || !canDownloadNow) return;
    setExporting("pdf");
    try {
      await exportDailyReportPdf(report, activeFilters);
    } finally {
      setExporting(null);
    }
  }

  function handleExportCsv() {
    if (exporting || !canDownloadNow) return;
    setExporting("csv");
    try {
      exportDailyReportCsv(report, activeFilters);
    } finally {
      setExporting(null);
    }
  }

  const recentAvailableDates = baseReport.availableDates.slice(0, 6);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Daily Report — ${formatDateDdMmYyyy(report.date)}`}
        description="Laporan kehadiran harian berdasarkan tanggal atau sesi beserta status kehadiran dan konfirmasi Stayed Until the End."
        actions={
          canExport ? (
            <div className="flex flex-wrap gap-2 print:hidden">
              <Button
                variant="outline"
                size="sm"
                disabled={!canDownloadNow}
                aria-disabled={exporting !== null || !canDownloadNow ? "true" : undefined}
                onClick={() => void handleExportExcel()}
              >
                {exporting === "excel" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                )}
                <span>Export Excel</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!canDownloadNow}
                aria-disabled={exporting !== null || !canDownloadNow ? "true" : undefined}
                onClick={() => void handleExportPdf()}
              >
                {exporting === "pdf" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <FileText className="h-4 w-4" aria-hidden="true" />
                )}
                <span>Export PDF</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!canDownloadNow}
                aria-disabled={exporting !== null || !canDownloadNow ? "true" : undefined}
                onClick={handleExportCsv}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Export CSV</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!canDownloadNow}
                onClick={() => window.print()}
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                <span>Print</span>
              </Button>
            </div>
          ) : undefined
        }
      />

      {/* Filters */}
      <section className="rounded-xl border border-border bg-card p-4 shadow-2xs print:hidden">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <div className="min-w-0 space-y-1">
            <Label htmlFor="daily-date" className="text-xs text-muted-foreground">
              Tanggal
            </Label>
            <Input
              id="daily-date"
              type="date"
              value={selectedDate}
              onChange={(event) => void loadDateOrSession(event.target.value, "")}
              className="w-full min-w-0"
            />
          </div>

          <div className="min-w-0 space-y-1">
            <Label htmlFor="daily-session" className="text-xs text-muted-foreground">
              Sesi ({baseReport.sessionsOnDate.length})
            </Label>
            <Select
              id="daily-session"
              value={selectedSessionId}
              disabled={baseReport.sessionsOnDate.length === 0}
              onChange={(event) => void loadDateOrSession(selectedDate, event.target.value)}
            >
              {baseReport.sessionsOnDate.length === 0 ? (
                <option value="">Tidak ada sesi</option>
              ) : (
                baseReport.sessionsOnDate.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.sessionName}
                  </option>
                ))
              )}
            </Select>
          </div>

          <div className="min-w-0 space-y-1">
            <Label htmlFor="daily-search" className="text-xs text-muted-foreground">
              Participant
            </Label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="daily-search"
                placeholder="ID atau nama…"
                value={participantSearch}
                onChange={(event) => setParticipantSearch(event.target.value)}
                className="pl-9"
              />
            </div>
          </div>

          <div className="min-w-0 space-y-1">
            <Label htmlFor="daily-group" className="text-xs text-muted-foreground">
              Kelompok
            </Label>
            <Select
              id="daily-group"
              value={groupFilter}
              onChange={(event) => setGroupFilter(event.target.value)}
            >
              <option value="">Semua Kelompok</option>
              {baseReport.filterOptions.groups.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </Select>
          </div>

          <div className="min-w-0 space-y-1">
            <Label htmlFor="daily-village" className="text-xs text-muted-foreground">
              Desa
            </Label>
            <Select
              id="daily-village"
              value={villageFilter}
              onChange={(event) => setVillageFilter(event.target.value)}
            >
              <option value="">Semua Desa</option>
              {baseReport.filterOptions.villages.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </Select>
          </div>

          <div className="min-w-0 space-y-1">
            <Label htmlFor="daily-status" className="text-xs text-muted-foreground">
              Status Kehadiran
            </Label>
            <Select
              id="daily-status"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as "" | AttendanceStatus)}
            >
              <option value="">Semua Status</option>
              <option value="present">Present</option>
              <option value="excused">Excused (Izin)</option>
              <option value="sick">Sick (Sakit)</option>
              <option value="absent">Absent</option>
            </Select>
          </div>
        </div>

        {/* Quick-jump dates for available sessions */}
        {recentAvailableDates.length > 0 ? (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border/70 pt-3">
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tanggal sesi terbaru:</span>
            </span>
            {recentAvailableDates.map((d) => {
              const isSelected = d === selectedDate;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => void loadDateOrSession(d, "")}
                  className={
                    isSelected
                      ? "rounded-md bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground tabular-nums"
                      : "rounded-md border border-border bg-muted/40 px-2 py-0.5 text-xs font-medium text-foreground tabular-nums transition-colors hover:bg-accent"
                  }
                >
                  {formatDateDdMmYyyy(d)}
                </button>
              );
            })}
          </div>
        ) : null}

        {hasActiveFilters ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="tabular-nums">
              Menampilkan {report.rows.length} dari {baseReport.rows.length} Participant pada{" "}
              {formatDateDdMmYyyy(report.date)} (export mengikuti filter aktif).
            </span>
            <button
              type="button"
              onClick={() => {
                setParticipantSearch("");
                setGroupFilter("");
                setVillageFilter("");
                setStatusFilter("");
              }}
              className="inline-flex items-center gap-1 rounded font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset Filter</span>
            </button>
          </div>
        ) : null}
      </section>

      {/* Selected Session Info Bar */}
      {report.selectedSession ? (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3.5 shadow-2xs">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-foreground">
                {report.selectedSession.sessionName}
              </h2>
              <SessionStatusBadge status={report.selectedSession.status} />
            </div>
            <p className="text-xs text-muted-foreground tabular-nums">
              {report.dateLabel} ({formatDateDdMmYyyy(report.date)}) ·{" "}
              {formatSessionTimeRange(
                report.selectedSession.startTime,
                report.selectedSession.endTime,
              )}
            </p>
          </div>
          <Link
            to="/sessions/$sessionId"
            params={{ sessionId: report.selectedSession.id }}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline print:hidden"
          >
            <span>Buka Detail Sesi</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>
      ) : null}

      {/* Summary KPI Cards */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl border border-border bg-card p-4 shadow-2xs">
          <p className="text-xs text-muted-foreground">Total Peserta</p>
          <p className="mt-1 text-xl font-semibold text-foreground tabular-nums">
            {report.summary.totalParticipants}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 shadow-2xs">
          <p className="text-xs text-status-positive-fg">Hadir (Present)</p>
          <p className="mt-1 text-xl font-semibold text-status-positive-fg tabular-nums">
            {report.summary.present}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 shadow-2xs">
          <p className="text-xs text-status-info-fg">Izin (Excused)</p>
          <p className="mt-1 text-xl font-semibold text-status-info-fg tabular-nums">
            {report.summary.excused}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 shadow-2xs">
          <p className="text-xs text-status-warning-fg">Sakit (Sick)</p>
          <p className="mt-1 text-xl font-semibold text-status-warning-fg tabular-nums">
            {report.summary.sick}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 shadow-2xs">
          <p className="text-xs text-status-danger-fg">Absent</p>
          <p className="mt-1 text-xl font-semibold text-status-danger-fg tabular-nums">
            {report.summary.absent}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 shadow-2xs">
          <p className="text-xs text-muted-foreground">Persentase Kehadiran</p>
          <p className="mt-1 text-xl font-semibold text-foreground tabular-nums">
            {formatAttendanceRate(report.summary.attendanceRate)}
          </p>
        </div>
      </section>

      {/* Participant Detail Table */}
      <section className="overflow-hidden rounded-xl border border-border bg-card shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">Nama Peserta</th>
                <th className="px-4 py-3">Kelompok</th>
                <th className="px-4 py-3">Desa</th>
                <th className="px-4 py-3">Status Kehadiran</th>
                <th className="px-4 py-3">Stayed Until the End</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                    Memuat Daily Report…
                  </td>
                </tr>
              ) : !report.selectedSession ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center">
                    <p className="font-medium text-foreground">
                      Tidak ada sesi tercatat pada {report.dateLabel}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Pilih tanggal lain atau klik salah satu tanggal sesi terbaru di atas.
                    </p>
                  </td>
                </tr>
              ) : report.rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center">
                    <p className="font-medium text-foreground">
                      Tidak ada Participant yang cocok dengan filter aktif
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Ubah kata kunci pencarian, kelompok, desa, atau status kehadiran.
                    </p>
                  </td>
                </tr>
              ) : (
                report.rows.map((row) => (
                  <tr key={row.participantUuid} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-foreground">
                      {row.participantId}
                    </td>
                    <td className="px-4 py-3 font-medium text-foreground">{row.fullName}</td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {formatGroupDisplay(row.group)}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{row.village}</td>
                    <td className="px-4 py-3">
                      <AttendanceStatusBadge status={row.attendanceStatus} />
                    </td>
                    <td className="px-4 py-3">
                      <DailyStayedBadge
                        attendanceStatus={row.attendanceStatus}
                        stayedUntilEnd={row.stayedUntilEnd}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
