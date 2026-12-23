import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertCircle,
  Ban,
  CalendarDays,
  CheckCircle2,
  Clock,
  Eye,
  Loader2,
  MoreHorizontal,
  Play,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EcoAvatarChip, EcoCardHeader, EcoTableCard } from "@/components/shared/eco-table";
import { FeedbackBanner } from "@/components/shared/feedback-banner";
import { PageHeader } from "@/components/shared/page-header";
import { SessionStatusBadge } from "@/components/shared/status-badges";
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
import { TimeInput24h } from "@/components/ui/time-input-24h";
import type { SessionStatus } from "@/lib/db/schema";
import { formatDateDdMmYyyy, formatSessionTimeRange } from "@/lib/format-date";
import { useLiveSync } from "@/lib/hooks/use-live-sync";
import {
  createSessionFn,
  deleteSessionFn,
  listSessionsFn,
  transitionSessionStatusFn,
} from "@/lib/server/sessions.functions";
import { hasPermission } from "@/modules/auth-access/permissions";
import { formatAttendanceRate } from "@/modules/reports/metrics";
import type { SessionListItem, SessionListResult } from "@/modules/sessions/types";

export const Route = createFileRoute("/_app/sessions/")({
  loader: async () => listSessionsFn({ data: { page: 1, pageSize: 100 } }),
  component: SessionsListPage,
});

function todayIsoDate(): string {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(new Date());
}

function SessionAttendanceCell({ counts }: { counts: SessionListItem["counts"] }) {
  const rateLabel = formatAttendanceRate(counts.attendanceRate);
  const progressPct =
    counts.attendanceRate !== null ? Math.min(100, Math.max(0, counts.attendanceRate)) : 0;

  const breakdown = [
    {
      code: "P",
      label: "Present (Hadir)",
      value: counts.present,
      activeClass: "border-status-positive-fg/20 bg-status-positive-bg text-status-positive-fg",
    },
    {
      code: "E",
      label: "Excused (Izin)",
      value: counts.excused,
      activeClass: "border-status-info-fg/20 bg-status-info-bg text-status-info-fg",
    },
    {
      code: "S",
      label: "Sick (Sakit)",
      value: counts.sick,
      activeClass: "border-status-warning-fg/20 bg-status-warning-bg text-status-warning-fg",
    },
    {
      code: "A",
      label: "Absent (Tidak Hadir)",
      value: counts.absent,
      activeClass: "border-status-danger-fg/20 bg-status-danger-bg text-status-danger-fg",
    },
  ] as const;

  return (
    <div className="min-w-[196px] max-w-[224px] space-y-1.5 tabular-nums">
      <div className="flex items-center justify-between gap-2">
        <span
          title={`Present (Hadir): ${counts.present} dari ${counts.totalParticipants} peserta`}
          className="inline-flex items-baseline gap-0.5 text-sm font-semibold text-foreground"
        >
          <span>{counts.present}</span>
          <span className="text-xs font-normal text-muted-foreground">
            /{counts.totalParticipants}
          </span>
          <span className="ms-1 text-[11px] font-medium text-muted-foreground">hadir</span>
        </span>
        <span
          title={`Attendance Rate: ${rateLabel}`}
          className="eco-mono-label inline-flex shrink-0 items-center rounded-full border border-brand-mid bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-primary"
        >
          {rateLabel}
        </span>
      </div>

      <div aria-hidden="true" className="h-1.5 w-full overflow-hidden rounded-full bg-border/45">
        <div
          className="h-full rounded-full bg-brand-strong transition-[width] duration-200"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <div className="grid grid-cols-4 gap-1">
        {breakdown.map((stat) => {
          const isNonZero = stat.value > 0;
          return (
            <span
              key={stat.code}
              title={`${stat.label}: ${stat.value} peserta`}
              className={
                isNonZero
                  ? `eco-mono-label inline-flex items-center justify-center gap-0.5 whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[10px] font-semibold leading-none ${stat.activeClass}`
                  : "eco-mono-label inline-flex items-center justify-center gap-0.5 whitespace-nowrap rounded-full border border-border/70 bg-card/80 px-1.5 py-0.5 text-[10px] font-medium leading-none text-muted-foreground"
              }
            >
              <span aria-hidden="true" className="opacity-80">
                {stat.code}
              </span>
              <span className="sr-only">{stat.label}: </span>
              <span>{stat.value}</span>
            </span>
          );
        })}
      </div>
    </div>
  );
}

function SessionsListPage() {
  const initialData = Route.useLoaderData();
  const { actor } = Route.useRouteContext();
  const canCreate = hasPermission(actor.role, "session:create");
  const canStart = hasPermission(actor.role, "session:start");
  const canComplete = hasPermission(actor.role, "session:complete");
  const canCancel = hasPermission(actor.role, "session:cancel");
  const canDelete = hasPermission(actor.role, "session:delete");

  const [data, setData] = useState<SessionListResult>(initialData);
  const [isCompleteDataset, setIsCompleteDataset] = useState(
    initialData.total <= initialData.items.length,
  );
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | SessionStatus>("");

  useEffect(() => {
    setData(initialData);
    setIsCompleteDataset(initialData.total <= initialData.items.length);
  }, [initialData]);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; message: string } | null>(
    null,
  );

  // Create Session Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [sessionName, setSessionName] = useState("");
  const [sessionDate, setSessionDate] = useState(todayIsoDate());
  const [startTime, setStartTime] = useState("19:00");
  const [endTime, setEndTime] = useState("21:00");
  const [formError, setFormError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const reload = useCallback(async () => {
    const fresh = await listSessionsFn({
      data: {
        page: 1,
        pageSize: isCompleteDataset ? 100 : 20,
        search: isCompleteDataset ? undefined : search.trim() || undefined,
        status: isCompleteDataset ? undefined : statusFilter || undefined,
      },
    });
    setData(fresh);
    if (isCompleteDataset) {
      setIsCompleteDataset(fresh.total <= fresh.items.length);
    }
  }, [isCompleteDataset, search, statusFilter]);

  useLiveSync({
    enabled: true,
    intervalMs: 8_000,
    paused: createOpen || isCreating,
    onSync: reload,
  });

  const isFirstFilterRun = useRef(true);
  const prevSearchRef = useRef(search);
  useEffect(() => {
    if (isFirstFilterRun.current) {
      isFirstFilterRun.current = false;
      return;
    }
    if (isCompleteDataset) {
      prevSearchRef.current = search;
      return;
    }
    const isSearchTyping = prevSearchRef.current !== search;
    prevSearchRef.current = search;
    const delay = isSearchTyping ? 150 : 0;
    const timer = setTimeout(() => {
      void reload();
    }, delay);
    return () => clearTimeout(timer);
  }, [isCompleteDataset, reload, search]);

  const visibleItems = useMemo(() => {
    if (!isCompleteDataset) {
      return data.items;
    }
    const q = search.trim().toLowerCase();
    return data.items.filter((item) => {
      if (statusFilter && item.status !== statusFilter) return false;
      if (q && !item.sessionName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [isCompleteDataset, data.items, search, statusFilter]);

  async function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isCreating) return;

    setFormError(null);
    setIsCreating(true);
    try {
      const result = await createSessionFn({
        data: {
          sessionName: sessionName.trim(),
          sessionDate,
          startTime,
          endTime,
        },
      });
      if (!result.ok) {
        setFormError(result.message);
        return;
      }
      setCreateOpen(false);
      setSessionName("");
      setData((prev) => ({
        ...prev,
        total: prev.total + 1,
        items: [result.data, ...prev.items],
      }));
      setFeedback({
        tone: "success",
        message: `Session "${result.data.sessionName}" dibuat dan ${result.data.counts.totalParticipants} Participant aktif terdaftar dengan status awal Absent.`,
      });
    } finally {
      setIsCreating(false);
    }
  }

  const [pendingAction, setPendingAction] = useState<
    | { kind: "transition"; item: SessionListItem; nextStatus: SessionStatus }
    | { kind: "delete"; item: SessionListItem }
    | null
  >(null);
  const [isActionPending, setIsActionPending] = useState(false);

  async function executeTransition(item: SessionListItem, nextStatus: SessionStatus) {
    setIsActionPending(true);
    try {
      const result = await transitionSessionStatusFn({
        data: { id: item.id, nextStatus },
      });
      if (!result.ok) {
        setFeedback({ tone: "error", message: result.message });
        return;
      }
      setData((prev) => ({
        ...prev,
        items: prev.items.map((row) => (row.id === item.id ? result.data : row)),
      }));
      setFeedback({
        tone: "success",
        message: `Status Session "${item.sessionName}" diperbarui.`,
      });
    } finally {
      setIsActionPending(false);
    }
  }

  async function executeDelete(item: SessionListItem) {
    setIsActionPending(true);
    try {
      const result = await deleteSessionFn({ data: item.id });
      if (!result.ok) {
        setFeedback({ tone: "error", message: result.message });
        return;
      }
      setData((prev) => ({
        ...prev,
        total: Math.max(0, prev.total - 1),
        items: prev.items.filter((row) => row.id !== item.id),
      }));
      setFeedback({
        tone: "success",
        message: `Session "${item.sessionName}" dihapus.`,
      });
    } finally {
      setIsActionPending(false);
    }
  }

  function handleTransition(item: SessionListItem, nextStatus: SessionStatus) {
    if (nextStatus === "cancelled" || nextStatus === "completed") {
      setPendingAction({ kind: "transition", item, nextStatus });
      return;
    }
    void executeTransition(item, nextStatus);
  }

  function handleDelete(item: SessionListItem) {
    setPendingAction({ kind: "delete", item });
  }

  async function handleConfirmPendingAction() {
    if (!pendingAction) return;
    const action = pendingAction;
    if (action.kind === "transition") {
      await executeTransition(action.item, action.nextStatus);
    } else {
      await executeDelete(action.item);
    }
    setPendingAction(null);
  }

  const hasFilters = Boolean(search || statusFilter);
  const ongoingCount = useMemo(
    () => visibleItems.filter((item) => item.status === "ongoing").length,
    [visibleItems],
  );
  const completedCount = useMemo(
    () => visibleItems.filter((item) => item.status === "completed").length,
    [visibleItems],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Session Management"
        description="Kelola jadwal dan lifecycle kegiatan pengajian (Terjadwal → Berlangsung → Selesai)."
        actions={
          canCreate ? (
            <Button
              onClick={() => {
                setFormError(null);
                setSessionDate(todayIsoDate());
                setCreateOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Buat Session</span>
            </Button>
          ) : undefined
        }
      />

      {feedback ? (
        <FeedbackBanner
          tone={feedback.tone}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      ) : null}

      <section className="eco-surface rounded-xl border border-border bg-card p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="relative md:col-span-2">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              aria-label="Cari nama Session"
              placeholder="Cari nama Session…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-10"
            />
          </div>
          <Select
            value={statusFilter || SELECT_ALL_VALUE}
            onValueChange={(value) =>
              setStatusFilter(value === SELECT_ALL_VALUE ? "" : (value as SessionStatus))
            }
          >
            <SelectTrigger aria-label="Filter status Session">
              <SelectValue placeholder="Semua Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SELECT_ALL_VALUE}>Semua Status</SelectItem>
              <SelectItem value="scheduled">Terjadwal</SelectItem>
              <SelectItem value="ongoing">Berlangsung</SelectItem>
              <SelectItem value="completed">Selesai</SelectItem>
              <SelectItem value="cancelled">Dibatalkan</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {hasFilters ? (
          <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
            <span className="tabular-nums">Menampilkan {visibleItems.length} Session.</span>
            <button
              type="button"
              onClick={() => {
                setSearch("");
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

      <EcoTableCard>
        <EcoCardHeader
          title="Daftar Session"
          description="Jadwal kegiatan pengajian beserta status lifecycle dan ringkasan kehadiran."
          stats={[
            { value: visibleItems.length, label: "Total session" },
            ...(ongoingCount > 0 ? [{ value: ongoingCount, label: "Berlangsung" }] : []),
            { value: completedCount, label: "Session selesai" },
          ]}
        />

        <div className="mt-5 overflow-x-auto">
          <table className="eco-pill-table min-w-[820px] text-sm">
            <thead>
              <tr>
                <th>Session</th>
                <th>Tanggal</th>
                <th>Waktu</th>
                <th>Status</th>
                <th>Kehadiran</th>
                <th className="text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {visibleItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center">
                    <p className="font-medium text-foreground">Belum ada Session</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Buat Session pengajian baru untuk mendaftarkan semua Participant aktif secara
                      otomatis.
                    </p>
                  </td>
                </tr>
              ) : (
                visibleItems.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div className="flex min-w-0 items-center gap-3">
                        <EcoAvatarChip
                          icon={<CalendarDays className="h-4 w-4" aria-hidden="true" />}
                        />
                        <div className="min-w-0">
                          <Link
                            to="/sessions/$sessionId"
                            params={{ sessionId: item.id }}
                            className="block truncate font-semibold text-foreground hover:text-primary hover:underline"
                          >
                            {item.sessionName}
                          </Link>
                          <p className="truncate text-xs text-muted-foreground">
                            Dibuat oleh {item.createdByName}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap font-medium text-foreground tabular-nums">
                      {formatDateDdMmYyyy(item.sessionDate)}
                    </td>
                    <td className="whitespace-nowrap text-muted-foreground tabular-nums">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {formatSessionTimeRange(item.startTime, item.endTime, {
                            includeZone: false,
                          })}
                        </span>
                      </span>
                    </td>
                    <td>
                      <SessionStatusBadge status={item.status} />
                    </td>
                    <td>
                      <SessionAttendanceCell counts={item.counts} />
                    </td>
                    <td>
                      {(() => {
                        const showStart = item.status === "scheduled" && canStart;
                        const showComplete = item.status === "ongoing" && canComplete;
                        const showCancel =
                          (item.status === "scheduled" || item.status === "ongoing") && canCancel;
                        const showDelete =
                          (item.status === "scheduled" || item.status === "cancelled") && canDelete;
                        const hasManagementActions =
                          showStart || showComplete || showCancel || showDelete;
                        const hasDestructiveActions = showCancel || showDelete;

                        return (
                          <div className="flex items-center justify-end gap-1.5">
                            <Link to="/sessions/$sessionId" params={{ sessionId: item.id }}>
                              <Button variant="outline" size="sm">
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Detail</span>
                              </Button>
                            </Link>
                            {hasManagementActions ? (
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    aria-label={`Aksi untuk ${item.sessionName}`}
                                    title="Menu aksi Session"
                                    className="h-9 w-9 rounded-full p-0 text-muted-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground"
                                  >
                                    <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-52">
                                  <DropdownMenuLabel className="truncate font-medium text-foreground">
                                    {item.sessionName}
                                  </DropdownMenuLabel>
                                  <DropdownMenuSeparator />
                                  {showStart ? (
                                    <DropdownMenuItem
                                      onSelect={() => handleTransition(item, "ongoing")}
                                    >
                                      <Play aria-hidden="true" />
                                      <span>Mulai Session</span>
                                    </DropdownMenuItem>
                                  ) : null}
                                  {showComplete ? (
                                    <DropdownMenuItem
                                      onSelect={() => handleTransition(item, "completed")}
                                    >
                                      <CheckCircle2 aria-hidden="true" />
                                      <span>Selesaikan Session</span>
                                    </DropdownMenuItem>
                                  ) : null}
                                  {(showStart || showComplete) && hasDestructiveActions ? (
                                    <DropdownMenuSeparator />
                                  ) : null}
                                  {showCancel ? (
                                    <DropdownMenuItem
                                      variant="destructive"
                                      onSelect={() => handleTransition(item, "cancelled")}
                                    >
                                      <Ban aria-hidden="true" />
                                      <span>Batalkan Session</span>
                                    </DropdownMenuItem>
                                  ) : null}
                                  {showDelete ? (
                                    <DropdownMenuItem
                                      variant="destructive"
                                      onSelect={() => handleDelete(item)}
                                    >
                                      <Trash2 aria-hidden="true" />
                                      <span>Hapus Session</span>
                                    </DropdownMenuItem>
                                  ) : null}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            ) : null}
                          </div>
                        );
                      })()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </EcoTableCard>

      {/* Create Session Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Buat Session Baru"
        description="Semua Participant berstatus Aktif akan otomatis terdaftar dengan status awal Absent."
      >
        {formError ? (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        ) : null}

        <form onSubmit={handleCreateSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="s-name">Nama Session</Label>
            <Input
              id="s-name"
              placeholder="Pengajian Rutin Pekan 4"
              value={sessionName}
              onChange={(event) => setSessionName(event.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="s-date">Tanggal Session</Label>
            <Input
              id="s-date"
              type="date"
              value={sessionDate}
              onChange={(event) => setSessionDate(event.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="s-start">Waktu Mulai (00.00–24.00 WIB)</Label>
              <TimeInput24h
                id="s-start"
                label="Waktu Mulai"
                value={startTime}
                onChange={setStartTime}
                allowMidnightEnd={false}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="s-end">Waktu Selesai (00.00–24.00 WIB)</Label>
              <TimeInput24h
                id="s-end"
                label="Waktu Selesai"
                value={endTime}
                onChange={setEndTime}
                allowMidnightEnd
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button type="submit" aria-disabled={isCreating ? "true" : undefined}>
              {isCreating ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              <span>Buat Session</span>
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingAction)}
        onClose={() => {
          if (!isActionPending) setPendingAction(null);
        }}
        onConfirm={handleConfirmPendingAction}
        title={
          pendingAction?.kind === "delete"
            ? "Hapus Session"
            : pendingAction?.kind === "transition" && pendingAction.nextStatus === "cancelled"
              ? "Batalkan Session"
              : "Selesaikan Session"
        }
        description={
          pendingAction?.kind === "delete"
            ? `Hapus permanen Session "${pendingAction.item.sessionName}"? Tindakan ini tidak dapat dibatalkan dan tercatat dalam Audit Log.`
            : pendingAction?.kind === "transition" && pendingAction.nextStatus === "cancelled"
              ? `Batalkan Session "${pendingAction.item.sessionName}"? Session yang dibatalkan tidak dihitung dalam Monthly Recap.`
              : pendingAction
                ? `Selesaikan Session "${pendingAction.item.sessionName}"? Setelah selesai, pencatatan kehadiran terkunci bagi Panitia.`
                : ""
        }
        confirmLabel={
          pendingAction?.kind === "delete"
            ? "Hapus Session"
            : pendingAction?.kind === "transition" && pendingAction.nextStatus === "cancelled"
              ? "Batalkan Session"
              : "Selesaikan Session"
        }
        tone={
          pendingAction?.kind === "delete" ||
          (pendingAction?.kind === "transition" && pendingAction.nextStatus === "cancelled")
            ? "destructive"
            : "default"
        }
        isPending={isActionPending}
      />
    </div>
  );
}
