import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Calendar,
  CalendarDays,
  Check,
  ChevronDown,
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
import { EcoAvatarChip, EcoCardHeader, EcoTableCard } from "@/components/shared/eco-table";
import { PageHeader } from "@/components/shared/page-header";
import { AttendanceStatusBadge, SessionStatusBadge } from "@/components/shared/status-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  SELECT_ALL_VALUE,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!canDownloadNow || exporting !== null}
                  >
                    {exporting !== null ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Download className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>{exporting !== null ? "Mengekspor…" : "Export"}</span>
                    <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuLabel>Export Daily Report</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    disabled={!canDownloadNow || exporting !== null}
                    onSelect={() => void handleExportExcel()}
                  >
                    <FileSpreadsheet aria-hidden="true" />
                    <span>Export Excel (.xlsx)</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={!canDownloadNow || exporting !== null}
                    onSelect={() => void handleExportPdf()}
                  >
                    <FileText aria-hidden="true" />
                    <span>Export PDF (.pdf)</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={!canDownloadNow || exporting !== null}
                    onSelect={handleExportCsv}
                  >
                    <Download aria-hidden="true" />
                    <span>Export CSV (.csv)</span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem disabled={!canDownloadNow} onSelect={() => window.print()}>
                    <Printer aria-hidden="true" />
                    <span>Print / Cetak</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ) : undefined
        }
      />

      {/* Filters */}
      <section className="eco-surface space-y-3.5 rounded-xl border border-border bg-card p-4 sm:p-5 print:hidden">
        {/* Primary Report Scope: Tanggal + Session */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="min-w-0 space-y-1.5 sm:col-span-4 lg:col-span-3">
            <Label htmlFor="daily-date" className="block text-xs font-medium text-muted-foreground">
              Tanggal
            </Label>
            <Input
              id="daily-date"
              type="date"
              value={selectedDate}
              disabled={isLoading}
              onChange={(event) => void loadDateOrSession(event.target.value, "")}
              className="w-full min-w-0"
            />
          </div>

          <div className="min-w-0 space-y-1.5 sm:col-span-8 lg:col-span-9">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="daily-session" className="text-xs font-medium text-muted-foreground">
                Session
              </Label>
              <span
                className={
                  baseReport.sessionsOnDate.length > 0 && !isLoading
                    ? "eco-mono-label inline-flex items-center rounded-full border border-brand-mid/70 bg-brand-soft px-2 py-0.5 text-[10px] font-semibold text-primary tabular-nums"
                    : "eco-mono-label inline-flex items-center rounded-full border border-border bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground tabular-nums"
                }
              >
                {isLoading
                  ? "Memuat…"
                  : baseReport.sessionsOnDate.length === 0
                    ? "Tidak ada sesi"
                    : `${baseReport.sessionsOnDate.length} sesi`}
              </span>
            </div>
            <Select
              value={selectedSessionId || undefined}
              disabled={isLoading || baseReport.sessionsOnDate.length === 0}
              onValueChange={(value) => void loadDateOrSession(selectedDate, value)}
            >
              <SelectTrigger
                id="daily-session"
                aria-busy={isLoading ? "true" : undefined}
                className="w-full min-w-0"
              >
                <span className="flex min-w-0 flex-1 items-center gap-2.5">
                  {isLoading ? (
                    <Loader2
                      className="size-4 shrink-0 animate-spin text-primary"
                      aria-hidden="true"
                    />
                  ) : (
                    <CalendarDays
                      className="size-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                  )}
                  <span className="min-w-0 flex-1 truncate">
                    <SelectValue
                      placeholder={
                        isLoading ? "Memuat daftar sesi…" : "Tidak ada sesi pada tanggal ini"
                      }
                    />
                  </span>
                </span>
              </SelectTrigger>
              <SelectContent>
                {baseReport.sessionsOnDate.map((s) => {
                  const hasTimeRange = Boolean(s.startTime && s.endTime);
                  const timeLabel = hasTimeRange
                    ? formatSessionTimeRange(s.startTime, s.endTime, { includeZone: false })
                    : null;
                  return (
                    <SelectItem key={s.id} value={s.id} className="py-2.5">
                      <span className="inline-flex max-w-full items-baseline gap-2">
                        <span className="truncate font-medium text-foreground">
                          {s.sessionName}
                        </span>
                        {timeLabel ? (
                          <span className="eco-mono-label shrink-0 text-[11px] text-muted-foreground tabular-nums">
                            {timeLabel}
                          </span>
                        ) : null}
                      </span>
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Secondary Participant Filters */}
        <div className="grid grid-cols-1 gap-3 border-t border-border/60 pt-3.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="daily-search" className="text-xs font-medium text-muted-foreground">
              Participant
            </Label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="daily-search"
                placeholder="ID atau nama…"
                value={participantSearch}
                onChange={(event) => setParticipantSearch(event.target.value)}
                className="pl-10"
              />
            </div>
          </div>

          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="daily-group" className="text-xs font-medium text-muted-foreground">
              Kelompok
            </Label>
            <Select
              value={groupFilter || SELECT_ALL_VALUE}
              onValueChange={(value) => setGroupFilter(value === SELECT_ALL_VALUE ? "" : value)}
            >
              <SelectTrigger id="daily-group">
                <SelectValue placeholder="Semua Kelompok" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SELECT_ALL_VALUE}>Semua Kelompok</SelectItem>
                {baseReport.filterOptions.groups.map((g) => (
                  <SelectItem key={g} value={g}>
                    {g}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="daily-village" className="text-xs font-medium text-muted-foreground">
              Desa
            </Label>
            <Select
              value={villageFilter || SELECT_ALL_VALUE}
              onValueChange={(value) => setVillageFilter(value === SELECT_ALL_VALUE ? "" : value)}
            >
              <SelectTrigger id="daily-village">
                <SelectValue placeholder="Semua Desa" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SELECT_ALL_VALUE}>Semua Desa</SelectItem>
                {baseReport.filterOptions.villages.map((v) => (
                  <SelectItem key={v} value={v}>
                    {v}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="daily-status" className="text-xs font-medium text-muted-foreground">
              Status Kehadiran
            </Label>
            <Select
              value={statusFilter || SELECT_ALL_VALUE}
              onValueChange={(value) =>
                setStatusFilter(value === SELECT_ALL_VALUE ? "" : (value as AttendanceStatus))
              }
            >
              <SelectTrigger id="daily-status">
                <SelectValue placeholder="Semua Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SELECT_ALL_VALUE}>Semua Status</SelectItem>
                <SelectItem value="present">Present</SelectItem>
                <SelectItem value="excused">Excused (Izin)</SelectItem>
                <SelectItem value="sick">Sick (Sakit)</SelectItem>
                <SelectItem value="absent">Absent</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Quick-jump dates for available sessions */}
        {recentAvailableDates.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-3">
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
                      ? "eco-mono-label rounded-full bg-cta px-2.5 py-0.5 text-xs font-semibold text-cta-foreground tabular-nums"
                      : "eco-mono-label rounded-full border border-border bg-secondary px-2.5 py-0.5 text-xs font-medium text-foreground tabular-nums transition-colors hover:bg-accent"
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
        <section className="eco-surface flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-5 py-4">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="eco-display text-lg text-foreground">
                {report.selectedSession.sessionName}
              </h2>
              <SessionStatusBadge status={report.selectedSession.status} />
            </div>
            <p className="eco-mono-label text-xs text-muted-foreground tabular-nums">
              {report.dateLabel} ·{" "}
              {formatSessionTimeRange(
                report.selectedSession.startTime,
                report.selectedSession.endTime,
              )}
            </p>
          </div>
          <Link
            to="/sessions/$sessionId"
            params={{ sessionId: report.selectedSession.id }}
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium text-primary transition-colors hover:bg-brand-soft hover:underline print:hidden"
          >
            <span>Buka Detail Sesi</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>
      ) : null}

      {/* Summary KPI Cards */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="eco-surface rounded-xl border border-border bg-card p-4">
          <p className="eco-mono-label text-xs text-muted-foreground">Total Peserta</p>
          <p className="eco-metric-value mt-1.5 text-2xl font-semibold text-foreground tabular-nums">
            {report.summary.totalParticipants}
          </p>
        </div>
        <div className="eco-surface rounded-xl border border-border bg-card p-4">
          <p className="eco-mono-label text-xs text-status-positive-fg">Hadir (Present)</p>
          <p className="eco-metric-value mt-1.5 text-2xl font-semibold text-status-positive-fg tabular-nums">
            {report.summary.present}
          </p>
        </div>
        <div className="eco-surface rounded-xl border border-border bg-card p-4">
          <p className="eco-mono-label text-xs text-status-info-fg">Izin (Excused)</p>
          <p className="eco-metric-value mt-1.5 text-2xl font-semibold text-status-info-fg tabular-nums">
            {report.summary.excused}
          </p>
        </div>
        <div className="eco-surface rounded-xl border border-border bg-card p-4">
          <p className="eco-mono-label text-xs text-status-warning-fg">Sakit (Sick)</p>
          <p className="eco-metric-value mt-1.5 text-2xl font-semibold text-status-warning-fg tabular-nums">
            {report.summary.sick}
          </p>
        </div>
        <div className="eco-surface rounded-xl border border-border bg-card p-4">
          <p className="eco-mono-label text-xs text-status-danger-fg">Absent</p>
          <p className="eco-metric-value mt-1.5 text-2xl font-semibold text-status-danger-fg tabular-nums">
            {report.summary.absent}
          </p>
        </div>
        <div className="eco-surface rounded-xl border border-brand-mid bg-brand-soft p-4">
          <p className="eco-mono-label text-xs text-accent-foreground">Persentase Kehadiran</p>
          <p className="eco-metric-value mt-1.5 text-2xl font-semibold text-accent-foreground tabular-nums">
            {formatAttendanceRate(report.summary.attendanceRate)}
          </p>
        </div>
      </section>

      {/* Participant Detail Pill-Row Table */}
      <EcoTableCard>
        <EcoCardHeader
          title="Detail Kehadiran Harian"
          description="Seluruh peserta pada sesi terpilih beserta status kehadiran dan konfirmasi akhir."
          stats={[
            {
              value: `${report.summary.present}/${report.summary.totalParticipants}`,
              label: "Peserta hadir",
            },
            {
              value: formatAttendanceRate(report.summary.attendanceRate),
              label: "Persentase hadir",
            },
          ]}
        />

        <div className="mt-5 overflow-x-auto">
          <table className="eco-pill-table min-w-[680px] text-sm">
            <thead>
              <tr>
                <th>Participant</th>
                <th>Kelompok</th>
                <th>Desa</th>
                <th>Status Kehadiran</th>
                <th>Stayed Until the End</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-muted-foreground">
                    Memuat Daily Report…
                  </td>
                </tr>
              ) : !report.selectedSession ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center">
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
                  <td colSpan={5} className="py-12 text-center">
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
                  <tr key={row.participantUuid}>
                    <td>
                      <div className="flex min-w-0 items-center gap-3">
                        <EcoAvatarChip name={row.fullName} />
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">{row.fullName}</p>
                          <p className="eco-mono-label truncate text-xs text-muted-foreground">
                            {row.participantId}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="text-foreground/90">{formatGroupDisplay(row.group)}</td>
                    <td className="text-muted-foreground">{row.village}</td>
                    <td>
                      <AttendanceStatusBadge status={row.attendanceStatus} />
                    </td>
                    <td>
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
      </EcoTableCard>
    </div>
  );
}
