import { createFileRoute } from "@tanstack/react-router";
import {
  Ban,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Loader2,
  Play,
  QrCode,
  RefreshCw,
  Search,
  Users,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EcoAvatarChip, EcoCardHeader, EcoTableCard } from "@/components/shared/eco-table";
import { FeedbackBanner } from "@/components/shared/feedback-banner";
import { QrScannerModal } from "@/components/shared/qr-scanner-modal";
import {
  AttendanceStatusBadge,
  SessionStatusBadge,
  StayedUntilEndBadge,
} from "@/components/shared/status-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  SELECT_ALL_VALUE,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { AttendanceStatus, SessionStatus } from "@/lib/db/schema";
import { formatDateDdMmYyyy, formatSessionTimeRange } from "@/lib/format-date";
import { useLiveSync } from "@/lib/hooks/use-live-sync";
import {
  updateAttendanceStatusFn,
  updateStayedUntilEndFn,
} from "@/lib/server/attendance.functions";
import { getSessionDetailFn, transitionSessionStatusFn } from "@/lib/server/sessions.functions";
import { cn } from "@/lib/utils";
import type { AttendanceMutationResult } from "@/modules/attendance/types";
import {
  canManageClosingRollCall,
  canMutateAttendance,
  hasPermission,
} from "@/modules/auth-access/permissions";
import { calculateAttendanceRate, formatAttendanceRate } from "@/modules/reports/metrics";
import type { SessionDetailParticipantRow, SessionDetailResult } from "@/modules/sessions/types";

interface SessionDetailSearch {
  tab?: "attendance" | "rollcall";
  scan?: string;
}

export const Route = createFileRoute("/_app/sessions/$sessionId")({
  validateSearch: (raw: Record<string, unknown>): SessionDetailSearch => ({
    tab: raw.tab === "rollcall" ? "rollcall" : "attendance",
    scan: typeof raw.scan === "string" ? raw.scan : undefined,
  }),
  // Single server RPC loads session metadata + all enrolled participants (Closing Roll Call is derived in memory).
  loader: async ({ params }) => getSessionDetailFn({ data: { id: params.sessionId } }),
  component: SessionDetailPage,
});

function recomputeCounts(rows: SessionDetailParticipantRow[]) {
  let present = 0;
  let sick = 0;
  let excused = 0;
  let absent = 0;
  let stayedTrue = 0;
  let stayedFalse = 0;
  let stayedUnconfirmed = 0;

  for (const row of rows) {
    if (row.attendanceStatus === "present") {
      present += 1;
      if (row.stayedUntilEnd === true) stayedTrue += 1;
      else if (row.stayedUntilEnd === false) stayedFalse += 1;
      else stayedUnconfirmed += 1;
    } else if (row.attendanceStatus === "sick") {
      sick += 1;
    } else if (row.attendanceStatus === "excused") {
      excused += 1;
    } else {
      absent += 1;
    }
  }

  return {
    totalParticipants: rows.length,
    present,
    sick,
    excused,
    absent,
    stayedTrue,
    stayedFalse,
    stayedUnconfirmed,
    attendanceRate: calculateAttendanceRate(present, rows.length),
  };
}

function SessionDetailPage() {
  const initialDetail = Route.useLoaderData();
  const { sessionId } = Route.useParams();
  const searchParams = Route.useSearch();
  const { actor } = Route.useRouteContext();

  const [detail, setDetail] = useState<SessionDetailResult>(initialDetail);

  useEffect(() => {
    setDetail(initialDetail);
  }, [initialDetail]);
  const [activeTab, setActiveTab] = useState<"attendance" | "rollcall">(
    searchParams.tab === "rollcall" ? "rollcall" : "attendance",
  );
  const [scannerOpen, setScannerOpen] = useState(
    searchParams.scan === "1" && initialDetail.session.status === "ongoing",
  );
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | AttendanceStatus>("");
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; message: string } | null>(
    null,
  );

  const canStart = hasPermission(actor.role, "session:start");
  const canComplete = hasPermission(actor.role, "session:complete");
  const canCancel = hasPermission(actor.role, "session:cancel");

  const { isSyncing, syncNow } = useLiveSync({
    enabled: true,
    intervalMs: detail.session.status === "ongoing" ? 4_000 : null,
    paused: busyRowId !== null || isTransitioning,
    onSync: async () => {
      const fresh = await getSessionDetailFn({ data: { id: sessionId } });
      setDetail(fresh);
    },
  });
  const canEditAttendanceNow = canMutateAttendance(actor.role, detail.session.status);
  const canEditRollCallNow = canManageClosingRollCall(actor.role, detail.session.status);
  const canScanQr = detail.session.status === "ongoing" && canEditAttendanceNow;

  // Instant client-side filtering & derived Closing Roll Call (0 extra network round trips!)
  const counts = useMemo(() => recomputeCounts(detail.participants), [detail.participants]);

  const filteredParticipants = useMemo(() => {
    const q = search.trim().toLowerCase();
    return detail.participants.filter((row) => {
      if (statusFilter && row.attendanceStatus !== statusFilter) {
        return false;
      }
      if (
        q &&
        !row.fullName.toLowerCase().includes(q) &&
        !row.participantId.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [detail.participants, search, statusFilter]);

  const rollCallParticipants = useMemo(
    () => detail.participants.filter((row) => row.attendanceStatus === "present"),
    [detail.participants],
  );
  const rollCallIsComplete = counts.present > 0 && counts.stayedUnconfirmed === 0;

  function patchParticipantRow(
    participantUuid: string,
    patch: {
      attendanceId?: string | null;
      attendanceStatus: AttendanceStatus;
      stayedUntilEnd: boolean | null;
      recordedAt?: string | null;
    },
  ) {
    setDetail((prev) => ({
      ...prev,
      participants: prev.participants.map((row) =>
        row.participantUuid === participantUuid
          ? {
              ...row,
              attendanceId:
                patch.attendanceId !== undefined ? patch.attendanceId : row.attendanceId,
              attendanceStatus: patch.attendanceStatus,
              stayedUntilEnd: patch.stayedUntilEnd,
              recordedAt: patch.recordedAt !== undefined ? patch.recordedAt : row.recordedAt,
            }
          : row,
      ),
    }));
  }

  const [pendingTransition, setPendingTransition] = useState<SessionStatus | null>(null);

  async function executeTransition(nextStatus: SessionStatus) {
    if (isTransitioning) return;
    setIsTransitioning(true);
    try {
      const result = await transitionSessionStatusFn({
        data: { id: sessionId, nextStatus },
      });
      if (!result.ok) {
        setFeedback({ tone: "error", message: result.message });
        return;
      }
      if (nextStatus !== "ongoing") {
        setScannerOpen(false);
      }
      setDetail((prev) => ({ ...prev, session: result.data }));
      setFeedback({ tone: "success", message: "Status Session diperbarui." });
    } finally {
      setIsTransitioning(false);
    }
  }

  function handleTransition(nextStatus: SessionStatus) {
    if (isTransitioning) return;
    if (nextStatus === "cancelled" || nextStatus === "completed") {
      setPendingTransition(nextStatus);
      return;
    }
    void executeTransition(nextStatus);
  }

  async function handleStatusChange(
    participantUuid: string,
    participantName: string,
    nextStatus: AttendanceStatus,
  ) {
    const previousRow = detail.participants.find((r) => r.participantUuid === participantUuid);
    if (!previousRow) return;

    const optimisticStayed =
      nextStatus === "present"
        ? previousRow.attendanceStatus === "present"
          ? previousRow.stayedUntilEnd
          : null
        : null;

    // Optimistic UI update (0ms perceived latency)
    patchParticipantRow(participantUuid, {
      attendanceStatus: nextStatus,
      stayedUntilEnd: optimisticStayed,
    });
    setBusyRowId(participantUuid);
    setFeedback(null);

    try {
      const result = await updateAttendanceStatusFn({
        data: {
          sessionId,
          participantUuid,
          attendanceStatus: nextStatus,
        },
      });
      if (!result.ok) {
        // Rollback on failure
        patchParticipantRow(participantUuid, {
          attendanceStatus: previousRow.attendanceStatus,
          stayedUntilEnd: previousRow.stayedUntilEnd,
          recordedAt: previousRow.recordedAt,
        });
        setFeedback({ tone: "error", message: result.message });
        return;
      }
      patchParticipantRow(participantUuid, {
        attendanceId: result.data.attendanceId,
        attendanceStatus: result.data.attendanceStatus,
        stayedUntilEnd: result.data.stayedUntilEnd,
        recordedAt: result.data.recordedAt,
      });
      setFeedback({
        tone: "success",
        message: `Attendance ${participantName} diubah menjadi ${nextStatus.toUpperCase()}.`,
      });
    } catch {
      patchParticipantRow(participantUuid, {
        attendanceStatus: previousRow.attendanceStatus,
        stayedUntilEnd: previousRow.stayedUntilEnd,
        recordedAt: previousRow.recordedAt,
      });
      setFeedback({
        tone: "error",
        message: "Gagal menyimpan perubahan. Periksa koneksi dan coba lagi.",
      });
    } finally {
      setBusyRowId(null);
    }
  }

  async function handleStayedChange(
    participantUuid: string,
    participantName: string,
    nextStayed: boolean | null,
  ) {
    const previousRow = detail.participants.find((r) => r.participantUuid === participantUuid);
    if (!previousRow) return;

    // Optimistic UI update (0ms perceived latency)
    patchParticipantRow(participantUuid, {
      attendanceStatus: previousRow.attendanceStatus,
      stayedUntilEnd: nextStayed,
    });
    setBusyRowId(participantUuid);
    setFeedback(null);

    try {
      const result = await updateStayedUntilEndFn({
        data: {
          sessionId,
          participantUuid,
          stayedUntilEnd: nextStayed,
        },
      });
      if (!result.ok) {
        patchParticipantRow(participantUuid, {
          attendanceStatus: previousRow.attendanceStatus,
          stayedUntilEnd: previousRow.stayedUntilEnd,
        });
        setFeedback({ tone: "error", message: result.message });
        return;
      }
      patchParticipantRow(participantUuid, {
        attendanceId: result.data.attendanceId,
        attendanceStatus: result.data.attendanceStatus,
        stayedUntilEnd: result.data.stayedUntilEnd,
        recordedAt: result.data.recordedAt,
      });
      const label =
        nextStayed === true
          ? "Sampai Selesai"
          : nextStayed === false
            ? "Pulang Awal (tetap Present)"
            : "Belum Dikonfirmasi";
      setFeedback({
        tone: "success",
        message: `Closing Roll Call ${participantName}: ${label}.`,
      });
    } catch {
      patchParticipantRow(participantUuid, {
        attendanceStatus: previousRow.attendanceStatus,
        stayedUntilEnd: previousRow.stayedUntilEnd,
      });
      setFeedback({
        tone: "error",
        message: "Gagal menyimpan perubahan. Periksa koneksi dan coba lagi.",
      });
    } finally {
      setBusyRowId(null);
    }
  }

  function handleQrRecorded(record: AttendanceMutationResult) {
    patchParticipantRow(record.participantUuid, {
      attendanceId: record.attendanceId,
      attendanceStatus: record.attendanceStatus,
      stayedUntilEnd: record.stayedUntilEnd,
      recordedAt: record.recordedAt,
    });
  }

  const { session } = detail;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {session.status === "ongoing" ? (
          <Badge tone="positive">
            <span
              className="h-1.5 w-1.5 rounded-full bg-status-positive-fg motion-safe:animate-pulse"
              aria-hidden="true"
            />
            <span>Sinkron otomatis</span>
          </Badge>
        ) : null}
        <Button
          variant="outline"
          size="sm"
          disabled={isSyncing}
          onClick={() => void syncNow()}
          aria-label="Segarkan data kehadiran"
        >
          <RefreshCw
            className={cn("h-3.5 w-3.5", isSyncing && "animate-spin")}
            aria-hidden="true"
          />
          <span>Segarkan</span>
        </Button>
      </div>

      {/* Session Header */}
      <section className="eco-surface rounded-xl border border-border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="eco-display text-2xl tracking-tight text-foreground sm:text-3xl">
                {session.sessionName}
              </h1>
              <SessionStatusBadge status={session.status} />
            </div>
            <p className="eco-mono-label mt-1.5 text-xs text-muted-foreground tabular-nums sm:text-sm">
              {formatDateDdMmYyyy(session.sessionDate)} ·{" "}
              {formatSessionTimeRange(session.startTime, session.endTime)} · Dibuat oleh{" "}
              {session.createdByName}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {canScanQr ? (
              <Button onClick={() => setScannerOpen(true)}>
                <QrCode className="h-4 w-4" aria-hidden="true" />
                <span>Scan QR</span>
              </Button>
            ) : null}
            {session.status === "scheduled" && canStart ? (
              <Button
                aria-disabled={isTransitioning ? "true" : undefined}
                onClick={() => void handleTransition("ongoing")}
              >
                {isTransitioning ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Play className="h-4 w-4" aria-hidden="true" />
                )}
                <span>Mulai Session</span>
              </Button>
            ) : null}
            {session.status === "ongoing" && canComplete ? (
              <Button
                variant="secondary"
                aria-disabled={isTransitioning ? "true" : undefined}
                onClick={() => void handleTransition("completed")}
              >
                {isTransitioning ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                )}
                <span>Selesaikan Session</span>
              </Button>
            ) : null}
            {(session.status === "scheduled" || session.status === "ongoing") && canCancel ? (
              <Button
                variant="destructive"
                aria-disabled={isTransitioning ? "true" : undefined}
                onClick={() => void handleTransition("cancelled")}
              >
                <Ban className="h-4 w-4" aria-hidden="true" />
                <span>Batalkan</span>
              </Button>
            ) : null}
          </div>
        </div>

        {/* Summary KPI Strip (PRD 11.5) */}
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-7">
          <div className="eco-inner-tile bg-secondary p-3">
            <p className="eco-mono-label text-[11px] text-muted-foreground">Total</p>
            <p className="eco-metric-value mt-1 text-xl font-semibold tabular-nums">
              {counts.totalParticipants}
            </p>
          </div>
          <div className="eco-inner-tile bg-status-positive-bg p-3">
            <p className="eco-mono-label text-[11px] text-status-positive-fg">Present</p>
            <p className="eco-metric-value mt-1 text-xl font-semibold text-status-positive-fg tabular-nums">
              {counts.present}
            </p>
          </div>
          <div className="eco-inner-tile bg-status-warning-bg p-3">
            <p className="eco-mono-label text-[11px] text-status-warning-fg">Sick</p>
            <p className="eco-metric-value mt-1 text-xl font-semibold text-status-warning-fg tabular-nums">
              {counts.sick}
            </p>
          </div>
          <div className="eco-inner-tile bg-status-info-bg p-3">
            <p className="eco-mono-label text-[11px] text-status-info-fg">Excused</p>
            <p className="eco-metric-value mt-1 text-xl font-semibold text-status-info-fg tabular-nums">
              {counts.excused}
            </p>
          </div>
          <div className="eco-inner-tile bg-status-danger-bg p-3">
            <p className="eco-mono-label text-[11px] text-status-danger-fg">Absent</p>
            <p className="eco-metric-value mt-1 text-xl font-semibold text-status-danger-fg tabular-nums">
              {counts.absent}
            </p>
          </div>
          <div className="eco-inner-tile bg-brand-soft p-3">
            <p className="eco-mono-label text-[11px] text-accent-foreground">Attendance Rate</p>
            <p className="eco-metric-value mt-1 text-xl font-semibold text-accent-foreground tabular-nums">
              {formatAttendanceRate(counts.attendanceRate)}
            </p>
          </div>
          <div className="eco-inner-tile bg-secondary p-3">
            <p className="eco-mono-label text-[11px] text-muted-foreground">Sampai Selesai</p>
            <p className="eco-metric-value mt-1 text-xl font-semibold tabular-nums">
              {counts.stayedTrue}/{counts.present}
            </p>
          </div>
        </div>
      </section>

      {feedback ? (
        <FeedbackBanner
          tone={feedback.tone}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      ) : null}

      {/* View Switcher Tabs */}
      <div
        role="tablist"
        aria-label="Mode tampilan Detail Session"
        className="flex w-full max-w-full flex-wrap gap-1 rounded-2xl border border-border bg-card p-1 shadow-2xs sm:inline-flex sm:w-auto sm:rounded-[31px]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "attendance"}
          onClick={() => setActiveTab("attendance")}
          className={cn(
            "inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-colors sm:flex-initial sm:rounded-[31px]",
            activeTab === "attendance"
              ? "bg-cta font-semibold text-cta-foreground shadow-2xs"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Manual Attendance</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "rollcall"}
          onClick={() => setActiveTab("rollcall")}
          className={cn(
            "inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-colors sm:flex-initial sm:rounded-[31px]",
            activeTab === "rollcall"
              ? "bg-cta font-semibold text-cta-foreground shadow-2xs"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          <ClipboardCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Closing Roll Call</span>
          <Badge tone={rollCallIsComplete ? "positive" : "warning"} className="tabular-nums">
            {counts.stayedTrue + counts.stayedFalse}/{counts.present}
          </Badge>
        </button>
      </div>

      {activeTab === "attendance" ? (
        <>
          <section className="eco-surface rounded-xl border border-border bg-card p-4 sm:p-5">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="relative md:col-span-2">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  aria-label="Cari ID atau Nama Participant di Session ini"
                  placeholder="Cari ID atau nama Participant…"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className="pl-10"
                />
              </div>
              <Select
                value={statusFilter || SELECT_ALL_VALUE}
                onValueChange={(value) =>
                  setStatusFilter(value === SELECT_ALL_VALUE ? "" : (value as AttendanceStatus))
                }
              >
                <SelectTrigger aria-label="Filter status kehadiran">
                  <SelectValue placeholder="Semua Attendance Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={SELECT_ALL_VALUE}>Semua Attendance Status</SelectItem>
                  <SelectItem value="present">Present</SelectItem>
                  <SelectItem value="sick">Sick</SelectItem>
                  <SelectItem value="excused">Excused</SelectItem>
                  <SelectItem value="absent">Absent</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </section>

          <EcoTableCard>
            <EcoCardHeader
              title="Daftar Kehadiran"
              description="Seluruh Participant aktif pada sesi ini beserta status kehadiran dan konfirmasi akhir."
              stats={[
                { value: `${counts.present}/${counts.totalParticipants}`, label: "Peserta hadir" },
                {
                  value: formatAttendanceRate(counts.attendanceRate),
                  label: "Attendance rate",
                },
              ]}
            />

            <div className="mt-5 overflow-x-auto">
              <table className="eco-pill-table min-w-[740px] text-sm">
                <thead>
                  <tr>
                    <th>Participant</th>
                    <th>Kelompok / Desa</th>
                    <th>Attendance Status</th>
                    <th>Stayed Until the End</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredParticipants.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-10 text-center text-muted-foreground">
                        Tidak ada Participant yang sesuai filter.
                      </td>
                    </tr>
                  ) : (
                    filteredParticipants.map((row) => {
                      const isRowBusy = busyRowId === row.participantUuid;
                      return (
                        <tr key={row.participantUuid}>
                          <td>
                            <div className="flex min-w-0 items-center gap-3">
                              <EcoAvatarChip name={row.fullName} />
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-foreground">
                                  {row.fullName}
                                </p>
                                <p className="eco-mono-label truncate text-xs text-muted-foreground">
                                  {row.participantId}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="text-muted-foreground">
                            {[row.group, row.village].filter(Boolean).join(" · ")}
                          </td>
                          <td>
                            {canEditAttendanceNow ? (
                              <div className="flex items-center gap-2">
                                <Select
                                  value={row.attendanceStatus}
                                  disabled={isRowBusy}
                                  onValueChange={(value) =>
                                    void handleStatusChange(
                                      row.participantUuid,
                                      row.fullName,
                                      value as AttendanceStatus,
                                    )
                                  }
                                >
                                  <SelectTrigger
                                    size="sm"
                                    aria-label={`Attendance status untuk ${row.fullName}`}
                                    className="max-w-36"
                                  >
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="present">Present</SelectItem>
                                    <SelectItem value="sick">Sick</SelectItem>
                                    <SelectItem value="excused">Excused</SelectItem>
                                    <SelectItem value="absent">Absent</SelectItem>
                                  </SelectContent>
                                </Select>
                                {isRowBusy ? (
                                  <Loader2
                                    className="h-4 w-4 animate-spin text-muted-foreground"
                                    aria-hidden="true"
                                  />
                                ) : null}
                              </div>
                            ) : (
                              <AttendanceStatusBadge status={row.attendanceStatus} />
                            )}
                          </td>
                          <td>
                            {row.attendanceStatus === "present" ? (
                              canEditRollCallNow ? (
                                <label className="inline-flex cursor-pointer items-center gap-2 text-xs">
                                  <input
                                    type="checkbox"
                                    checked={row.stayedUntilEnd === true}
                                    disabled={isRowBusy}
                                    onChange={(event) =>
                                      void handleStayedChange(
                                        row.participantUuid,
                                        row.fullName,
                                        event.target.checked,
                                      )
                                    }
                                    className="h-4 w-4 rounded border-input accent-primary"
                                  />
                                  <StayedUntilEndBadge value={row.stayedUntilEnd} />
                                </label>
                              ) : (
                                <StayedUntilEndBadge value={row.stayedUntilEnd} />
                              )
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </EcoTableCard>
        </>
      ) : (
        <section className="space-y-4">
          <div className="eco-surface rounded-xl border border-border bg-card p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="eco-display text-xl text-foreground sm:text-2xl">
                  Closing Roll Call — Konfirmasi Sampai Selesai
                </h2>
                <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
                  Hanya menampilkan Participant berstatus Present. Participant yang pulang awal
                  tetap berstatus Present (tidak otomatis menjadi Absent).
                </p>
              </div>
              {counts.present === 0 ? (
                <Badge tone="neutral">Belum ada Participant Present</Badge>
              ) : rollCallIsComplete ? (
                <Badge tone="positive">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Closing Roll Call Selesai</span>
                </Badge>
              ) : (
                <Badge tone="warning">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{counts.stayedUnconfirmed} belum dikonfirmasi</span>
                </Badge>
              )}
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="eco-inner-tile bg-secondary p-3.5">
                <p className="eco-mono-label text-[11px] text-muted-foreground">Total Present</p>
                <p className="eco-metric-value mt-1 text-xl font-semibold tabular-nums">
                  {counts.present}
                </p>
              </div>
              <div className="eco-inner-tile bg-status-positive-bg p-3.5">
                <p className="eco-mono-label text-[11px] text-status-positive-fg">Sampai Selesai</p>
                <p className="eco-metric-value mt-1 text-xl font-semibold text-status-positive-fg tabular-nums">
                  {counts.stayedTrue}
                </p>
              </div>
              <div className="eco-inner-tile bg-status-warning-bg p-3.5">
                <p className="eco-mono-label text-[11px] text-status-warning-fg">Pulang Awal</p>
                <p className="eco-metric-value mt-1 text-xl font-semibold text-status-warning-fg tabular-nums">
                  {counts.stayedFalse}
                </p>
              </div>
              <div className="eco-inner-tile bg-secondary p-3.5">
                <p className="eco-mono-label text-[11px] text-muted-foreground">
                  Belum Dikonfirmasi
                </p>
                <p className="eco-metric-value mt-1 text-xl font-semibold tabular-nums">
                  {counts.stayedUnconfirmed}
                </p>
              </div>
            </div>
          </div>

          <EcoTableCard>
            <EcoCardHeader
              title="Daftar Konfirmasi Present"
              description="Konfirmasi apakah peserta mengikuti kegiatan hingga akhir sesi."
              stats={[
                { value: counts.stayedTrue, label: "Sampai selesai" },
                { value: counts.stayedUnconfirmed, label: "Belum dikonfirmasi" },
              ]}
            />

            {rollCallParticipants.length === 0 ? (
              <div className="px-6 py-10 text-center">
                <p className="font-medium text-foreground">
                  Belum ada Participant berstatus Present
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Catat kehadiran melalui Scan QR atau Manual Attendance terlebih dahulu.
                </p>
              </div>
            ) : (
              <ul className="mt-5 space-y-2">
                {rollCallParticipants.map((row) => {
                  const isRowBusy = busyRowId === row.participantUuid;
                  return (
                    <li
                      key={row.participantUuid}
                      className="eco-pill-row flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <EcoAvatarChip name={row.fullName} />
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">
                            {row.fullName}{" "}
                            <span className="eco-mono-label font-mono text-xs font-normal text-muted-foreground">
                              ({row.participantId})
                            </span>
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {[row.group, row.village].filter(Boolean).join(" · ")}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <StayedUntilEndBadge value={row.stayedUntilEnd} />
                        {canEditRollCallNow ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Button
                              size="sm"
                              variant={row.stayedUntilEnd === true ? "default" : "outline"}
                              disabled={isRowBusy}
                              onClick={() =>
                                void handleStayedChange(row.participantUuid, row.fullName, true)
                              }
                            >
                              Sampai Selesai
                            </Button>
                            <Button
                              size="sm"
                              variant={row.stayedUntilEnd === false ? "secondary" : "outline"}
                              disabled={isRowBusy}
                              onClick={() =>
                                void handleStayedChange(row.participantUuid, row.fullName, false)
                              }
                            >
                              Pulang Awal
                            </Button>
                            {row.stayedUntilEnd !== null ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={isRowBusy}
                                onClick={() =>
                                  void handleStayedChange(row.participantUuid, row.fullName, null)
                                }
                              >
                                Reset
                              </Button>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </EcoTableCard>
        </section>
      )}

      <QrScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        sessionId={sessionId}
        sessionName={session.sessionName}
        onRecorded={handleQrRecorded}
      />

      <ConfirmDialog
        open={Boolean(pendingTransition)}
        onClose={() => {
          if (!isTransitioning) setPendingTransition(null);
        }}
        onConfirm={async () => {
          if (!pendingTransition) return;
          const next = pendingTransition;
          await executeTransition(next);
          setPendingTransition(null);
        }}
        title={pendingTransition === "cancelled" ? "Batalkan Session" : "Selesaikan Session"}
        description={
          pendingTransition === "cancelled"
            ? `Batalkan Session "${session.sessionName}"? Session yang dibatalkan tidak dihitung dalam Monthly Recap.`
            : `Selesaikan Session "${session.sessionName}"?${counts.stayedUnconfirmed > 0 ? ` Masih ada ${counts.stayedUnconfirmed} Participant Present yang belum dikonfirmasi di Closing Roll Call.` : ""} Pencatatan kehadiran akan terkunci bagi Panitia.`
        }
        confirmLabel={pendingTransition === "cancelled" ? "Batalkan Session" : "Selesaikan Session"}
        tone={pendingTransition === "cancelled" ? "destructive" : "default"}
        isPending={isTransitioning}
      />
    </div>
  );
}
