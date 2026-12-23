import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  AlertCircle,
  CalendarDays,
  ChevronDown,
  Clock,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Loader2,
  Printer,
  QrCode,
  RotateCcw,
  Search,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { EcoAvatarChip, EcoCardHeader, EcoTableCard } from "@/components/shared/eco-table";
import { FeedbackBanner } from "@/components/shared/feedback-banner";
import { PageHeader } from "@/components/shared/page-header";
import { QrCard } from "@/components/shared/qr-card";
import {
  ActiveStatusBadge,
  AttendanceStatusBadge,
  StayedUntilEndBadge,
} from "@/components/shared/status-badges";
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
import { Modal } from "@/components/ui/modal";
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
  exportParticipantProfileCsv,
  exportParticipantProfileExcel,
  exportParticipantProfilePdf,
} from "@/lib/export/participant-profile-export";
import { formatDateDdMmYyyy, formatGroupDisplay, formatSessionTimeRange } from "@/lib/format-date";
import {
  getParticipantProfilePageDataFn,
  regenerateParticipantQrFn,
} from "@/lib/server/participants.functions";
import { hasPermission } from "@/modules/auth-access/permissions";
import { formatBatchLabel, type ParticipantRecord } from "@/modules/participants/types";
import {
  filterParticipantHistoryRows,
  formatAttendanceRate,
  type ParticipantHistoryFilterCriteria,
} from "@/modules/reports/metrics";

const DISPLAY_PAGE_SIZE = 15;

export const Route = createFileRoute("/_app/participants/$participantId")({
  loader: async ({ params }) => getParticipantProfilePageDataFn({ data: params.participantId }),
  errorComponent: ParticipantProfileErrorState,
  component: ParticipantProfilePage,
});

function ParticipantProfileErrorState({ error }: { error: unknown }) {
  const message =
    error instanceof Error && error.message
      ? error.message
      : "Data Participant tidak ditemukan atau gagal dimuat.";

  return (
    <div className="space-y-6">
      <section
        role="alert"
        className="rounded-xl border border-destructive/30 bg-card px-6 py-10 text-center shadow-2xs"
      >
        <AlertCircle className="mx-auto h-9 w-9 text-destructive" aria-hidden="true" />
        <h1 className="mt-3 text-lg font-semibold text-foreground">
          Participant Profile Tidak Ditemukan
        </h1>
        <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{message}</p>
        <div className="mt-5">
          <Link to="/participants">
            <Button>Kembali ke Daftar Participants</Button>
          </Link>
        </div>
      </section>
    </div>
  );
}

function ParticipantProfilePage() {
  const { detail, switcherOptions } = Route.useLoaderData();
  const { actor } = Route.useRouteContext();
  const navigate = useNavigate();

  const canExport = hasPermission(actor.role, "report:export");
  const canRegenerateQr = hasPermission(actor.role, "participant:qr:manage");

  const [participant, setParticipant] = useState<ParticipantRecord>(detail.participant);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | AttendanceStatus>("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [isRegeneratingQr, setIsRegeneratingQr] = useState(false);
  const [exporting, setExporting] = useState<"pdf" | "excel" | "csv" | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; message: string } | null>(
    null,
  );

  // Keep state synced when switching participant via Participant Switcher or direct navigation.
  useEffect(() => {
    setParticipant(detail.participant);
    setDateFrom("");
    setDateTo("");
    setStatusFilter("");
    setSearch("");
    setPage(1);
    setFeedback(null);
  }, [detail.participant]);

  const activeFilters = useMemo<ParticipantHistoryFilterCriteria>(
    () => ({
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      attendanceStatus: statusFilter || undefined,
      search: search.trim() || undefined,
    }),
    [dateFrom, dateTo, statusFilter, search],
  );

  // Shared reporting logic:
  // - Date range scopes the 9 KPI metrics AND the history table/exports.
  // - Attendance Status & Search narrow the table/exports without distorting period KPIs.
  const filtered = useMemo(
    () => filterParticipantHistoryRows(detail.history, activeFilters),
    [detail.history, activeFilters],
  );

  const totalPages = Math.max(1, Math.ceil(filtered.filteredRows.length / DISPLAY_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  const visibleRows = useMemo(() => {
    const start = (safePage - 1) * DISPLAY_PAGE_SIZE;
    return filtered.filteredRows.slice(start, start + DISPLAY_PAGE_SIZE);
  }, [filtered.filteredRows, safePage]);

  const hasDateFilter = Boolean(dateFrom || dateTo);
  const hasAnyFilter = Boolean(dateFrom || dateTo || statusFilter || search.trim());
  const invalidDateRange = Boolean(dateFrom && dateTo && dateFrom > dateTo);

  function resetFilters() {
    setDateFrom("");
    setDateTo("");
    setStatusFilter("");
    setSearch("");
    setPage(1);
  }

  async function handleRegenerateQr() {
    if (isRegeneratingQr) return;
    setIsRegeneratingQr(true);
    try {
      const result = await regenerateParticipantQrFn({ data: participant.id });
      if (!result.ok) {
        setFeedback({ tone: "error", message: result.message });
        return;
      }
      setParticipant(result.data);
      setFeedback({
        tone: "success",
        message: `QR Token untuk ${result.data.fullName} diregenerasi. Token lama kini tidak berlaku.`,
      });
    } finally {
      setIsRegeneratingQr(false);
    }
  }

  async function handleExport(kind: "pdf" | "excel" | "csv") {
    if (!canExport || exporting) return;
    setExporting(kind);
    try {
      const exportPayload = {
        participant,
        summary: filtered.summary,
        rows: filtered.filteredRows,
        filters: activeFilters,
      };
      if (kind === "csv") {
        exportParticipantProfileCsv(exportPayload);
      } else if (kind === "excel") {
        await exportParticipantProfileExcel(exportPayload);
      } else {
        await exportParticipantProfilePdf(exportPayload);
      }
    } catch {
      setFeedback({
        tone: "error",
        message: "Gagal membuat file export. Silakan coba lagi.",
      });
    } finally {
      setExporting(null);
    }
  }

  const periodBadgeLabel = hasDateFilter
    ? `Periode: ${dateFrom ? formatDateDdMmYyyy(dateFrom) : "Awal"} s/d ${dateTo ? formatDateDdMmYyyy(dateTo) : "Terbaru"}`
    : "Seluruh Sesi Selesai";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Participant Profile & Attendance History"
        description="Ringkasan identitas, statistik partisipasi, dan riwayat kehadiran pada seluruh sesi berstatus Selesai."
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <Button variant="outline" size="sm" onClick={() => setQrModalOpen(true)}>
              <QrCode className="h-4 w-4" aria-hidden="true" />
              <span>QR Code</span>
            </Button>
            {canExport ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" disabled={exporting !== null}>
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
                  <DropdownMenuLabel>Export Riwayat</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    disabled={exporting !== null}
                    onSelect={() => void handleExport("excel")}
                  >
                    <FileSpreadsheet aria-hidden="true" />
                    <span>Export Excel (.xlsx)</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={exporting !== null}
                    onSelect={() => void handleExport("pdf")}
                  >
                    <FileText aria-hidden="true" />
                    <span>Export PDF (.pdf)</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={exporting !== null}
                    onSelect={() => void handleExport("csv")}
                  >
                    <Download aria-hidden="true" />
                    <span>Export CSV (.csv)</span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => window.print()}>
                    <Printer aria-hidden="true" />
                    <span>Print / Cetak</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        }
      />

      {feedback ? (
        <FeedbackBanner
          tone={feedback.tone}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      ) : null}

      {/* Participant Profile Card + Quick Switcher */}
      <section className="eco-surface rounded-xl border border-border bg-card p-5 sm:p-6">
        <div className="flex flex-col gap-4 border-b border-border/70 pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3.5">
            <EcoAvatarChip name={participant.fullName} className="h-12 w-12 text-sm" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="eco-mono-label rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold text-foreground">
                  {participant.participantId}
                </span>
                <ActiveStatusBadge status={participant.status} />
                <Badge tone="neutral">{formatBatchLabel(participant.batch)}</Badge>
              </div>
              <h2 className="eco-display mt-1.5 truncate text-xl text-foreground sm:text-2xl">
                {participant.fullName}
              </h2>
            </div>
          </div>

          {switcherOptions.length > 1 ? (
            <div className="w-full shrink-0 sm:w-64 print:hidden">
              <Label
                htmlFor="participant-switcher"
                className="mb-1 block text-xs text-muted-foreground"
              >
                Pindah Participant
              </Label>
              <Select
                value={participant.id}
                onValueChange={(nextId) => {
                  if (nextId && nextId !== participant.id) {
                    void navigate({
                      to: "/participants/$participantId",
                      params: { participantId: nextId },
                    });
                  }
                }}
              >
                <SelectTrigger id="participant-switcher" aria-label="Pilih Participant">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {switcherOptions.map((option) => (
                    <SelectItem key={option.id} value={option.id}>
                      {option.participantId} — {option.fullName}
                      {option.status === "inactive" ? " (Nonaktif)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <div>
            <dt className="text-xs font-medium text-muted-foreground">Participant ID</dt>
            <dd className="mt-1 font-mono text-sm font-semibold text-foreground">
              {participant.participantId}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-muted-foreground">Full Name</dt>
            <dd className="mt-1 text-sm font-medium text-foreground">{participant.fullName}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-muted-foreground">Group</dt>
            <dd className="mt-1 text-sm text-foreground">
              {formatGroupDisplay(participant.group)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-muted-foreground">Village</dt>
            <dd className="mt-1 text-sm text-foreground">{participant.village}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-muted-foreground">Batch</dt>
            <dd className="mt-1 text-sm text-foreground">{formatBatchLabel(participant.batch)}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-muted-foreground">Active Status</dt>
            <dd className="mt-1">
              <ActiveStatusBadge status={participant.status} />
            </dd>
          </div>
        </dl>
      </section>

      {/* Attendance Statistics (9 Metrics — Completed Sessions Only) */}
      <section aria-labelledby="attendance-stats-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="attendance-stats-heading"
            className="eco-display text-lg text-foreground sm:text-xl"
          >
            Attendance Statistics
          </h2>
          <span className="eco-mono-label inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground shadow-2xs">
            <CalendarDays className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>{periodBadgeLabel}</span>
          </span>
        </div>

        {/* Row 1: 6 Core Attendance Metrics */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="eco-surface rounded-xl border border-border bg-card p-4">
            <p className="eco-mono-label text-xs font-medium text-muted-foreground">
              Total Sessions
            </p>
            <p className="eco-metric-value mt-1.5 text-2xl font-semibold text-foreground tabular-nums">
              {filtered.summary.totalSessions}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Sesi selesai</p>
          </div>

          <div className="eco-surface rounded-xl border border-border bg-card p-4">
            <p className="eco-mono-label text-xs font-medium text-status-positive-fg">Present</p>
            <p className="eco-metric-value mt-1.5 text-2xl font-semibold text-status-positive-fg tabular-nums">
              {filtered.summary.present}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Hadir</p>
          </div>

          <div className="eco-surface rounded-xl border border-border bg-card p-4">
            <p className="eco-mono-label text-xs font-medium text-status-info-fg">Excused</p>
            <p className="eco-metric-value mt-1.5 text-2xl font-semibold text-status-info-fg tabular-nums">
              {filtered.summary.excused}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Izin</p>
          </div>

          <div className="eco-surface rounded-xl border border-border bg-card p-4">
            <p className="eco-mono-label text-xs font-medium text-status-warning-fg">Sick</p>
            <p className="eco-metric-value mt-1.5 text-2xl font-semibold text-status-warning-fg tabular-nums">
              {filtered.summary.sick}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Sakit</p>
          </div>

          <div className="eco-surface rounded-xl border border-border bg-card p-4">
            <p className="eco-mono-label text-xs font-medium text-status-danger-fg">Absent</p>
            <p className="eco-metric-value mt-1.5 text-2xl font-semibold text-status-danger-fg tabular-nums">
              {filtered.summary.absent}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Tanpa kehadiran</p>
          </div>

          <div className="eco-surface rounded-xl border border-brand-mid bg-brand-soft p-4">
            <p className="eco-mono-label text-xs font-medium text-accent-foreground">
              Attendance Rate
            </p>
            <p className="eco-metric-value mt-1.5 text-2xl font-semibold text-accent-foreground tabular-nums">
              {formatAttendanceRate(filtered.summary.attendanceRate)}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Present / Completed</p>
          </div>
        </div>

        {/* Row 2: 3 Closing Roll Call Metrics (Present Sessions) */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="eco-surface rounded-xl border border-border bg-card p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="eco-mono-label text-xs font-medium text-muted-foreground">
                Stayed Until End
              </p>
              <Badge tone="positive">Sampai Selesai</Badge>
            </div>
            <p className="eco-metric-value mt-2 text-2xl font-semibold text-foreground tabular-nums">
              {filtered.summary.stayedUntilEnd}
            </p>
          </div>

          <div className="eco-surface rounded-xl border border-border bg-card p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="eco-mono-label text-xs font-medium text-muted-foreground">Left Early</p>
              <Badge tone="warning">Pulang Awal</Badge>
            </div>
            <p className="eco-metric-value mt-2 text-2xl font-semibold text-foreground tabular-nums">
              {filtered.summary.leftEarly}
            </p>
          </div>

          <div className="eco-surface rounded-xl border border-border bg-card p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="eco-mono-label text-xs font-medium text-muted-foreground">
                Unconfirmed
              </p>
              <Badge tone="neutral">Belum Dikonfirmasi</Badge>
            </div>
            <p className="eco-metric-value mt-2 text-2xl font-semibold text-foreground tabular-nums">
              {filtered.summary.unconfirmed}
            </p>
          </div>
        </div>
      </section>

      {/* Attendance History Filter Bar */}
      <section className="eco-surface rounded-xl border border-border bg-card p-4 sm:p-5 print:hidden">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <div className="min-w-0 space-y-1 sm:col-span-2 xl:col-span-2">
            <Label htmlFor="profile-search" className="text-xs text-muted-foreground">
              Cari Session Name atau Tanggal
            </Label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="profile-search"
                placeholder="Cari nama pengajian atau dd-mm-yyyy…"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                className="pl-10"
              />
            </div>
          </div>

          <div className="min-w-0 space-y-1">
            <Label htmlFor="profile-date-from" className="text-xs text-muted-foreground">
              Tanggal Mulai
            </Label>
            <Input
              id="profile-date-from"
              type="date"
              value={dateFrom}
              onChange={(event) => {
                setDateFrom(event.target.value);
                setPage(1);
              }}
            />
          </div>

          <div className="min-w-0 space-y-1">
            <Label htmlFor="profile-date-to" className="text-xs text-muted-foreground">
              Tanggal Akhir
            </Label>
            <Input
              id="profile-date-to"
              type="date"
              value={dateTo}
              onChange={(event) => {
                setDateTo(event.target.value);
                setPage(1);
              }}
            />
          </div>

          <div className="min-w-0 space-y-1 sm:col-span-2 xl:col-span-1">
            <Label htmlFor="profile-status" className="text-xs text-muted-foreground">
              Attendance Status
            </Label>
            <Select
              value={statusFilter || SELECT_ALL_VALUE}
              onValueChange={(value) => {
                setStatusFilter(value === SELECT_ALL_VALUE ? "" : (value as AttendanceStatus));
                setPage(1);
              }}
            >
              <SelectTrigger id="profile-status">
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

        {invalidDateRange ? (
          <p role="alert" className="mt-2.5 text-xs font-medium text-destructive">
            Tanggal Mulai lebih besar dari Tanggal Akhir — tidak ada sesi yang cocok.
          </p>
        ) : null}

        {hasAnyFilter ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="tabular-nums">
              Menampilkan {filtered.filteredRows.length} dari {detail.history.length} sesi selesai
              {canExport ? " (export mengikuti filter aktif)." : "."}
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset Filter</span>
            </button>
          </div>
        ) : null}
      </section>

      {/* Attendance History Pill-Row Table */}
      <EcoTableCard>
        <EcoCardHeader
          title="Attendance History"
          description="Hanya menampilkan sesi berstatus Selesai. Sesi Terjadwal, Berlangsung, dan Dibatalkan tidak dihitung."
          stats={[
            { value: filtered.filteredRows.length, label: "Sesi ditampilkan" },
            {
              value: formatAttendanceRate(filtered.summary.attendanceRate),
              label: "Attendance rate",
            },
          ]}
        />

        <div className="mt-5 overflow-x-auto">
          <table className="eco-pill-table min-w-[680px] text-sm">
            <thead>
              <tr>
                <th>Session</th>
                <th>Date</th>
                <th>Time</th>
                <th>Attendance Status</th>
                <th>Closing Roll Call</th>
                <th className="text-right print:hidden">Detail</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center">
                    <p className="font-medium text-foreground">
                      {hasAnyFilter
                        ? "Tidak ada riwayat yang cocok dengan filter"
                        : "Belum ada riwayat sesi selesai"}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {hasAnyFilter
                        ? "Ubah rentang tanggal, status, atau kata kunci pencarian."
                        : "Riwayat kehadiran akan muncul otomatis setelah sesi pengajian berstatus Selesai."}
                    </p>
                  </td>
                </tr>
              ) : (
                visibleRows.map((entry) => (
                  <tr key={entry.sessionId}>
                    <td>
                      <div className="flex min-w-0 items-center gap-3">
                        <EcoAvatarChip
                          icon={<CalendarDays className="h-4 w-4" aria-hidden="true" />}
                        />
                        <span className="truncate font-semibold text-foreground">
                          {entry.sessionName}
                        </span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap font-medium text-foreground tabular-nums">
                      {formatDateDdMmYyyy(entry.sessionDate)}
                    </td>
                    <td className="whitespace-nowrap text-muted-foreground tabular-nums">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock
                          className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <span>
                          {formatSessionTimeRange(entry.startTime, entry.endTime, {
                            includeZone: false,
                          })}
                        </span>
                      </span>
                    </td>
                    <td>
                      <AttendanceStatusBadge status={entry.attendanceStatus} />
                    </td>
                    <td>
                      {entry.attendanceStatus === "present" ? (
                        <StayedUntilEndBadge value={entry.stayedUntilEnd} />
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="text-right print:hidden">
                      <Link
                        to="/sessions/$sessionId"
                        params={{ sessionId: entry.sessionId }}
                        className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium text-primary transition-colors hover:bg-brand-soft hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span>Detail Sesi</span>
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-4 text-xs text-muted-foreground print:hidden">
            <span className="eco-mono-label tabular-nums">
              Halaman {safePage} dari {totalPages} ({filtered.filteredRows.length} sesi)
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Sebelumnya
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Berikutnya
              </Button>
            </div>
          </div>
        ) : null}
      </EcoTableCard>

      {/* QR Code Preview & Regenerate Modal */}
      <Modal
        open={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        title="QR Code Participant"
        description="Gunakan kartu QR ini untuk pemindaian kehadiran pada Session yang berlangsung."
      >
        <QrCard
          participantId={participant.participantId}
          fullName={participant.fullName}
          group={participant.group}
          village={participant.village}
          qrToken={participant.qrToken}
          canRegenerate={canRegenerateQr}
          isRegenerating={isRegeneratingQr}
          onRegenerate={() => void handleRegenerateQr()}
        />
      </Modal>
    </div>
  );
}
