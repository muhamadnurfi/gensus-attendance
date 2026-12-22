import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowLeft,
  CalendarDays,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Loader2,
  Printer,
  QrCode,
  RotateCcw,
  Search,
  UserCheck,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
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
      <div className="print:hidden">
        <Link
          to="/participants"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Kembali ke Participants</span>
        </Link>
      </div>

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
      {/* Back navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link
          to="/participants"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Kembali ke Participants</span>
        </Link>
      </div>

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
              <>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={exporting !== null}
                  onClick={() => void handleExport("pdf")}
                >
                  {exporting === "pdf" ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <FileText className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>PDF</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={exporting !== null}
                  onClick={() => void handleExport("excel")}
                >
                  {exporting === "excel" ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Excel</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={exporting !== null}
                  onClick={() => void handleExport("csv")}
                >
                  {exporting === "csv" ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Download className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>CSV</span>
                </Button>
                <Button variant="outline" size="sm" onClick={() => window.print()}>
                  <Printer className="h-4 w-4" aria-hidden="true" />
                  <span>Print</span>
                </Button>
              </>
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
      <section className="rounded-xl border border-border bg-card p-5 shadow-2xs">
        <div className="flex flex-col gap-4 border-b border-border/80 pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-primary ring-1 ring-inset ring-brand-mid/70">
              <UserCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-xs font-semibold text-foreground">
                  {participant.participantId}
                </span>
                <ActiveStatusBadge status={participant.status} />
                <Badge tone="neutral">{formatBatchLabel(participant.batch)}</Badge>
              </div>
              <h2 className="mt-1.5 truncate text-lg font-semibold text-foreground sm:text-xl">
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
                id="participant-switcher"
                aria-label="Pilih Participant"
                value={participant.id}
                onChange={(event) => {
                  const nextId = event.target.value;
                  if (nextId && nextId !== participant.id) {
                    void navigate({
                      to: "/participants/$participantId",
                      params: { participantId: nextId },
                    });
                  }
                }}
              >
                {switcherOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.participantId} — {option.fullName}
                    {option.status === "inactive" ? " (Nonaktif)" : ""}
                  </option>
                ))}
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
          <h2 id="attendance-stats-heading" className="text-base font-semibold text-foreground">
            Attendance Statistics
          </h2>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-xs font-medium text-muted-foreground">
            <CalendarDays className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>{periodBadgeLabel}</span>
          </span>
        </div>

        {/* Row 1: 6 Core Attendance Metrics */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-xl border border-border bg-card p-4 shadow-2xs">
            <p className="text-xs font-medium text-muted-foreground">Total Sessions</p>
            <p className="mt-1.5 text-2xl font-semibold text-foreground tabular-nums">
              {filtered.summary.totalSessions}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Sesi selesai</p>
          </div>

          <div className="rounded-xl border border-border bg-card p-4 shadow-2xs">
            <p className="text-xs font-medium text-status-positive-fg">Present</p>
            <p className="mt-1.5 text-2xl font-semibold text-status-positive-fg tabular-nums">
              {filtered.summary.present}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Hadir</p>
          </div>

          <div className="rounded-xl border border-border bg-card p-4 shadow-2xs">
            <p className="text-xs font-medium text-status-info-fg">Excused</p>
            <p className="mt-1.5 text-2xl font-semibold text-status-info-fg tabular-nums">
              {filtered.summary.excused}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Izin</p>
          </div>

          <div className="rounded-xl border border-border bg-card p-4 shadow-2xs">
            <p className="text-xs font-medium text-status-warning-fg">Sick</p>
            <p className="mt-1.5 text-2xl font-semibold text-status-warning-fg tabular-nums">
              {filtered.summary.sick}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Sakit</p>
          </div>

          <div className="rounded-xl border border-border bg-card p-4 shadow-2xs">
            <p className="text-xs font-medium text-status-danger-fg">Absent</p>
            <p className="mt-1.5 text-2xl font-semibold text-status-danger-fg tabular-nums">
              {filtered.summary.absent}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Tanpa kehadiran</p>
          </div>

          <div className="rounded-xl border border-brand-mid/80 bg-brand-soft/60 p-4 shadow-2xs">
            <p className="text-xs font-medium text-accent-foreground">Attendance Rate</p>
            <p className="mt-1.5 text-2xl font-semibold text-accent-foreground tabular-nums">
              {formatAttendanceRate(filtered.summary.attendanceRate)}
            </p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Present / Completed</p>
          </div>
        </div>

        {/* Row 2: 3 Closing Roll Call Metrics (Present Sessions) */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-border bg-card p-4 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">Stayed Until End</p>
              <Badge tone="positive">Sampai Selesai</Badge>
            </div>
            <p className="mt-2 text-2xl font-semibold text-foreground tabular-nums">
              {filtered.summary.stayedUntilEnd}
            </p>
          </div>

          <div className="rounded-xl border border-border bg-card p-4 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">Left Early</p>
              <Badge tone="warning">Pulang Awal</Badge>
            </div>
            <p className="mt-2 text-2xl font-semibold text-foreground tabular-nums">
              {filtered.summary.leftEarly}
            </p>
          </div>

          <div className="rounded-xl border border-border bg-card p-4 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">Unconfirmed</p>
              <Badge tone="neutral">Belum Dikonfirmasi</Badge>
            </div>
            <p className="mt-2 text-2xl font-semibold text-foreground tabular-nums">
              {filtered.summary.unconfirmed}
            </p>
          </div>
        </div>
      </section>

      {/* Attendance History Filter Bar */}
      <section className="rounded-xl border border-border bg-card p-4 shadow-2xs print:hidden">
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
              id="profile-status"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value as "" | AttendanceStatus);
                setPage(1);
              }}
            >
              <option value="">Semua Status</option>
              <option value="present">Present</option>
              <option value="excused">Excused (Izin)</option>
              <option value="sick">Sick (Sakit)</option>
              <option value="absent">Absent</option>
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

      {/* Attendance History Table */}
      <section className="overflow-hidden rounded-xl border border-border bg-card shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Attendance History</h2>
            <p className="text-xs text-muted-foreground">
              Hanya menampilkan sesi berstatus Selesai. Sesi Terjadwal, Berlangsung, dan Dibatalkan
              tidak dihitung.
            </p>
          </div>
          <span className="text-xs text-muted-foreground tabular-nums">
            {filtered.filteredRows.length} sesi
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Session Name</th>
                <th className="px-4 py-3">Attendance Status</th>
                <th className="px-4 py-3">Closing Roll Call Status</th>
                <th className="px-4 py-3 text-right print:hidden">Session</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center">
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
                  <tr key={entry.sessionId} className="hover:bg-muted/30">
                    <td className="px-4 py-3 text-muted-foreground tabular-nums">
                      <div className="font-medium text-foreground">
                        {formatDateDdMmYyyy(entry.sessionDate)}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {formatSessionTimeRange(entry.startTime, entry.endTime, {
                          includeZone: false,
                        })}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-medium text-foreground">{entry.sessionName}</td>
                    <td className="px-4 py-3">
                      <AttendanceStatusBadge status={entry.attendanceStatus} />
                    </td>
                    <td className="px-4 py-3">
                      {entry.attendanceStatus === "present" ? (
                        <StayedUntilEndBadge value={entry.stayedUntilEnd} />
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right print:hidden">
                      <Link
                        to="/sessions/$sessionId"
                        params={{ sessionId: entry.sessionId }}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-primary transition-colors hover:bg-brand-soft hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
          <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted-foreground print:hidden">
            <span className="tabular-nums">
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
      </section>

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
