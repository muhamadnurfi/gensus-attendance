import { createFileRoute, redirect } from "@tanstack/react-router";
import { Eye, Lock, RefreshCw, RotateCcw, Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import type { AuditAction, AuditTargetType, UserRole } from "@/lib/db/schema";
import { listAuditLogsFn } from "@/lib/server/audit.functions";
import type { AuditLogListResult, AuditLogRecord, AuditSnapshot } from "@/modules/audit/types";
import { hasPermission } from "@/modules/auth-access/permissions";

const DISPLAY_PAGE_SIZE = 20;

interface ActionMeta {
  label: string;
  tone: NonNullable<BadgeProps["tone"]>;
}

const ACTION_META: Record<AuditAction, ActionMeta> = {
  // Participant
  PARTICIPANT_CREATE: { label: "Tambah Participant", tone: "positive" },
  PARTICIPANT_UPDATE: { label: "Edit Participant", tone: "info" },
  PARTICIPANT_ACTIVATE: { label: "Aktifkan Participant", tone: "positive" },
  PARTICIPANT_DEACTIVATE: { label: "Nonaktifkan Participant", tone: "warning" },
  PARTICIPANT_DELETE: { label: "Hapus Participant", tone: "danger" },
  PARTICIPANT_QR_REGENERATE: { label: "Regenerasi QR", tone: "warning" },
  // Committee
  COMMITTEE_CREATE: { label: "Buat Akun Panitia", tone: "positive" },
  COMMITTEE_UPDATE: { label: "Edit Akun Panitia", tone: "info" },
  COMMITTEE_ACTIVATE: { label: "Aktifkan Panitia", tone: "positive" },
  COMMITTEE_DEACTIVATE: { label: "Nonaktifkan Panitia", tone: "warning" },
  // Session
  SESSION_CREATE: { label: "Buat Session", tone: "positive" },
  SESSION_UPDATE: { label: "Edit Session", tone: "info" },
  SESSION_STATUS: { label: "Ubah Status Session", tone: "info" },
  SESSION_CANCEL: { label: "Batalkan Session", tone: "warning" },
  SESSION_DELETE: { label: "Hapus Session", tone: "danger" },
  // Attendance
  ATTENDANCE_CREATE: { label: "Catat Attendance", tone: "positive" },
  ATTENDANCE_STATUS: { label: "Ubah Status Attendance", tone: "info" },
  ATTENDANCE_UPDATE: { label: "Update Attendance", tone: "info" },
  ATTENDANCE_STAYED: { label: "Konfirmasi Sampai Akhir", tone: "info" },
  // Authentication
  LOGIN_SUCCESS: { label: "Login Berhasil", tone: "positive" },
  LOGIN_FAILED: { label: "Login Gagal", tone: "danger" },
  LOGOUT: { label: "Logout", tone: "neutral" },
};

const ACTION_GROUPS: Array<{ groupLabel: string; actions: AuditAction[] }> = [
  {
    groupLabel: "Participant",
    actions: [
      "PARTICIPANT_CREATE",
      "PARTICIPANT_UPDATE",
      "PARTICIPANT_ACTIVATE",
      "PARTICIPANT_DEACTIVATE",
      "PARTICIPANT_DELETE",
      "PARTICIPANT_QR_REGENERATE",
    ],
  },
  {
    groupLabel: "Committee",
    actions: ["COMMITTEE_CREATE", "COMMITTEE_UPDATE", "COMMITTEE_ACTIVATE", "COMMITTEE_DEACTIVATE"],
  },
  {
    groupLabel: "Session",
    actions: [
      "SESSION_CREATE",
      "SESSION_UPDATE",
      "SESSION_STATUS",
      "SESSION_CANCEL",
      "SESSION_DELETE",
    ],
  },
  {
    groupLabel: "Attendance",
    actions: ["ATTENDANCE_CREATE", "ATTENDANCE_STATUS", "ATTENDANCE_UPDATE", "ATTENDANCE_STAYED"],
  },
  {
    groupLabel: "Authentication",
    actions: ["LOGIN_SUCCESS", "LOGIN_FAILED", "LOGOUT"],
  },
];

const TARGET_TYPE_LABEL: Record<AuditTargetType, string> = {
  participant: "Participant",
  committee: "Committee",
  session: "Session",
  attendance: "Attendance",
  auth: "Authentication",
};

const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;

function toJakartaParts(iso: string) {
  const shifted = new Date(new Date(iso).getTime() + JAKARTA_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const day = String(shifted.getUTCDate()).padStart(2, "0");
  const hours = String(shifted.getUTCHours()).padStart(2, "0");
  const minutes = String(shifted.getUTCMinutes()).padStart(2, "0");
  const seconds = String(shifted.getUTCSeconds()).padStart(2, "0");
  return {
    dateKey: `${year}-${month}-${day}`,
    dateDisplay: `${day}-${month}-${year}`,
    timeDisplay: `${hours}:${minutes}:${seconds} WIB`,
  };
}

function getActorRoleMeta(role: string): { label: string; tone: NonNullable<BadgeProps["tone"]> } {
  if (role === "admin") {
    return { label: "Admin", tone: "info" };
  }
  if (role === "panitia") {
    return { label: "Panitia", tone: "neutral" };
  }
  if (role === "anonymous") {
    return { label: "Anonim", tone: "warning" };
  }
  return { label: "Sistem", tone: "neutral" };
}

function formatDiffValue(value: unknown): string {
  if (value === undefined) return "—";
  if (value === null) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "string" || typeof value === "number") return String(value);
  return JSON.stringify(value);
}

interface ChangedFieldRow {
  field: string;
  before: string;
  after: string;
}

function computeChangedFields(
  beforeValue: AuditSnapshot | null,
  afterValue: AuditSnapshot | null,
): ChangedFieldRow[] {
  if (!beforeValue || !afterValue) {
    return [];
  }
  const keys = Array.from(new Set([...Object.keys(beforeValue), ...Object.keys(afterValue)]));
  const diffs: ChangedFieldRow[] = [];
  for (const key of keys) {
    const beforeStr = formatDiffValue(beforeValue[key]);
    const afterStr = formatDiffValue(afterValue[key]);
    if (beforeStr !== afterStr) {
      diffs.push({ field: key, before: beforeStr, after: afterStr });
    }
  }
  return diffs;
}

export const Route = createFileRoute("/_app/audit-logs")({
  beforeLoad: ({ context }) => {
    if (!hasPermission(context.actor.role, "audit:read")) {
      throw redirect({ to: "/dashboard" });
    }
  },
  loader: async () =>
    listAuditLogsFn({
      data: { page: 1, pageSize: 100 },
    }),
  component: AuditLogPage,
});

function AuditLogPage() {
  const initialData = Route.useLoaderData();

  const [data, setData] = useState<AuditLogListResult>(initialData);
  const [isCompleteDataset, setIsCompleteDataset] = useState(
    initialData.total <= initialData.items.length,
  );
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState<AuditAction | "">("");
  const [actorRoleFilter, setActorRoleFilter] = useState<UserRole | "">("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedLog, setSelectedLog] = useState<AuditLogRecord | null>(null);

  useEffect(() => {
    setData(initialData);
    setIsCompleteDataset(initialData.total <= initialData.items.length);
  }, [initialData]);

  const reloadFromServer = useCallback(
    async (targetPage = 1, loadFullWhenUnfiltered = false) => {
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const hasAnyFilter = Boolean(
          search.trim() || actionFilter || actorRoleFilter || dateFrom || dateTo,
        );
        const fresh = await listAuditLogsFn({
          data: {
            page: targetPage,
            pageSize: loadFullWhenUnfiltered && !hasAnyFilter ? 100 : DISPLAY_PAGE_SIZE,
            search: search.trim() || undefined,
            action: actionFilter || undefined,
            actorRole: actorRoleFilter || undefined,
            dateFrom: dateFrom || undefined,
            dateTo: dateTo || undefined,
          },
        });
        setData(fresh);
        if (loadFullWhenUnfiltered && !hasAnyFilter) {
          setIsCompleteDataset(fresh.total <= fresh.items.length);
        }
      } catch (error) {
        setErrorMessage(error instanceof Error ? error.message : "Gagal memuat data Audit Log.");
      } finally {
        setIsLoading(false);
      }
    },
    [search, actionFilter, actorRoleFilter, dateFrom, dateTo],
  );

  const isFirstFilterRun = useRef(true);
  const prevSearchRef = useRef(search);
  useEffect(() => {
    if (isFirstFilterRun.current) {
      isFirstFilterRun.current = false;
      return;
    }
    setPage(1);
    if (isCompleteDataset) {
      prevSearchRef.current = search;
      return;
    }
    const isSearchTyping = prevSearchRef.current !== search;
    prevSearchRef.current = search;
    const delay = isSearchTyping ? 150 : 0;
    const timer = setTimeout(() => {
      void reloadFromServer(1, false);
    }, delay);
    return () => clearTimeout(timer);
  }, [isCompleteDataset, reloadFromServer, search]);

  const filteredAllItems = useMemo(() => {
    if (!isCompleteDataset) {
      return data.items;
    }
    const q = search.trim().toLowerCase();
    return data.items.filter((item) => {
      if (actionFilter && item.action !== actionFilter) return false;
      if (actorRoleFilter && item.actorRole !== actorRoleFilter) return false;
      if (dateFrom || dateTo) {
        const { dateKey } = toJakartaParts(item.timestamp);
        if (dateFrom && dateKey < dateFrom) return false;
        if (dateTo && dateKey > dateTo) return false;
      }
      if (q) {
        const actionLabel = ACTION_META[item.action]?.label.toLowerCase() ?? "";
        const haystack =
          `${item.summary} ${item.actorName} ${item.targetId ?? ""} ${item.action} ${actionLabel}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [isCompleteDataset, data.items, search, actionFilter, actorRoleFilter, dateFrom, dateTo]);

  const effectiveTotal = isCompleteDataset ? filteredAllItems.length : data.total;
  const totalPages = Math.max(1, Math.ceil(effectiveTotal / DISPLAY_PAGE_SIZE));
  const visibleItems = useMemo(() => {
    if (!isCompleteDataset) {
      return data.items;
    }
    const start = (page - 1) * DISPLAY_PAGE_SIZE;
    return filteredAllItems.slice(start, start + DISPLAY_PAGE_SIZE);
  }, [isCompleteDataset, data.items, filteredAllItems, page]);

  const hasFilters = Boolean(search || actionFilter || actorRoleFilter || dateFrom || dateTo);

  function resetFilters() {
    setSearch("");
    setActionFilter("");
    setActorRoleFilter("");
    setDateFrom("");
    setDateTo("");
    setPage(1);
  }

  const changedFields = useMemo(
    () =>
      selectedLog ? computeChangedFields(selectedLog.beforeValue, selectedLog.afterValue) : [],
    [selectedLog],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">Audit Log</h1>
            <Badge tone="neutral">
              <Lock className="h-3 w-3" aria-hidden="true" />
              <span>Append-only · Read-only</span>
            </Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Rekam jejak permanen seluruh aktivitas penting sistem untuk akuntabilitas dan audit
            Admin.
          </p>
        </div>

        <Button
          variant="outline"
          disabled={isLoading}
          onClick={() => {
            setPage(1);
            void reloadFromServer(1, true);
          }}
        >
          <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} aria-hidden="true" />
          <span>Muat Ulang</span>
        </Button>
      </div>

      {/* Filters (PRD 16.5) */}
      <section
        aria-label="Filter Audit Log"
        className="rounded-xl border border-border bg-card p-4 shadow-2xs"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-6">
          <div className="min-w-0 space-y-1 sm:col-span-2 xl:col-span-2">
            <Label htmlFor="audit-search" className="text-xs text-muted-foreground">
              Cari Ringkasan, Aktor, atau Target ID
            </Label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="audit-search"
                placeholder="Cari aktivitas, nama aktor, atau ID…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="pl-10"
              />
            </div>
          </div>

          <div className="min-w-0 space-y-1">
            <Label htmlFor="audit-action" className="text-xs text-muted-foreground">
              Tipe Aktivitas
            </Label>
            <Select
              id="audit-action"
              value={actionFilter}
              onChange={(event) => setActionFilter(event.target.value as AuditAction | "")}
            >
              <option value="">Semua Aktivitas</option>
              {ACTION_GROUPS.map((group) => (
                <optgroup key={group.groupLabel} label={group.groupLabel}>
                  {group.actions.map((action) => (
                    <option key={action} value={action}>
                      {ACTION_META[action].label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </div>

          <div className="min-w-0 space-y-1">
            <Label htmlFor="audit-role" className="text-xs text-muted-foreground">
              Role Aktor
            </Label>
            <Select
              id="audit-role"
              value={actorRoleFilter}
              onChange={(event) => setActorRoleFilter(event.target.value as UserRole | "")}
            >
              <option value="">Semua Role</option>
              <option value="admin">Admin</option>
              <option value="panitia">Panitia</option>
            </Select>
          </div>

          <div className="min-w-0 space-y-1">
            <Label htmlFor="audit-date-from" className="text-xs text-muted-foreground">
              Tanggal Mulai
            </Label>
            <Input
              id="audit-date-from"
              type="date"
              value={dateFrom}
              onChange={(event) => setDateFrom(event.target.value)}
            />
          </div>

          <div className="min-w-0 space-y-1">
            <Label htmlFor="audit-date-to" className="text-xs text-muted-foreground">
              Tanggal Akhir
            </Label>
            <Input
              id="audit-date-to"
              type="date"
              value={dateTo}
              onChange={(event) => setDateTo(event.target.value)}
            />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <div role="status" aria-live="polite" className="tabular-nums">
            Menampilkan {visibleItems.length} dari {effectiveTotal} catatan Audit Log.
          </div>
          {hasFilters ? (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 rounded font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset Filter</span>
            </button>
          ) : null}
        </div>
      </section>

      {errorMessage ? (
        <div
          role="alert"
          className="rounded-xl border border-status-danger-fg/20 bg-status-danger-bg px-4 py-3 text-sm text-status-danger-fg"
        >
          {errorMessage}
        </div>
      ) : null}

      {/* Read-Only Audit Log Table (PRD 16.5) */}
      <section
        aria-label="Tabel Audit Log"
        className="overflow-hidden rounded-xl border border-border bg-card shadow-2xs"
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[840px] text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Waktu</th>
                <th className="px-4 py-3">Aktor</th>
                <th className="px-4 py-3">Aktivitas</th>
                <th className="px-4 py-3">Ringkasan Perubahan</th>
                <th className="px-4 py-3 text-right">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading && visibleItems.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                    Memuat catatan Audit Log…
                  </td>
                </tr>
              ) : visibleItems.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center">
                    <p className="font-medium text-foreground">Tidak ada catatan Audit Log</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {hasFilters
                        ? "Ubah kata kunci, tipe aktivitas, atau rentang tanggal lalu coba lagi."
                        : "Aktivitas mutasi sistem akan otomatis tercatat di sini."}
                    </p>
                  </td>
                </tr>
              ) : (
                visibleItems.map((log) => {
                  const time = toJakartaParts(log.timestamp);
                  const roleMeta = getActorRoleMeta(log.actorRole);
                  const actionMeta = ACTION_META[log.action] ?? {
                    label: log.action,
                    tone: "neutral" as const,
                  };
                  const hasSnapshot = Boolean(log.beforeValue || log.afterValue);

                  return (
                    <tr key={log.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3 align-top text-muted-foreground tabular-nums">
                        <div className="font-medium text-foreground">{time.dateDisplay}</div>
                        <div className="text-xs">{time.timeDisplay}</div>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="font-medium text-foreground">{log.actorName}</div>
                        <div className="mt-1">
                          <Badge tone={roleMeta.tone}>{roleMeta.label}</Badge>
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <Badge tone={actionMeta.tone}>{actionMeta.label}</Badge>
                        <div className="mt-1 text-xs text-muted-foreground">
                          {TARGET_TYPE_LABEL[log.targetType] ?? log.targetType}
                        </div>
                      </td>
                      <td className="max-w-md px-4 py-3 align-top">
                        <p className="text-foreground">{log.summary}</p>
                        {log.targetId ? (
                          <p className="mt-1 truncate font-mono text-xs text-muted-foreground">
                            ID: {log.targetId}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-right align-top">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setSelectedLog(log)}
                          aria-label={`Lihat detail perubahan: ${log.summary}`}
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{hasSnapshot ? "Detail" : "Info"}</span>
                        </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-xs text-muted-foreground">
            <span className="tabular-nums">
              Halaman {page} dari {totalPages} ({effectiveTotal} catatan)
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1 || isLoading}
                onClick={() => {
                  const prev = Math.max(1, page - 1);
                  setPage(prev);
                  if (!isCompleteDataset) {
                    void reloadFromServer(prev, false);
                  }
                }}
              >
                Sebelumnya
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages || isLoading}
                onClick={() => {
                  const next = Math.min(totalPages, page + 1);
                  setPage(next);
                  if (!isCompleteDataset) {
                    void reloadFromServer(next, false);
                  }
                }}
              >
                Berikutnya
              </Button>
            </div>
          </div>
        ) : null}
      </section>

      {/* Detail Perubahan Modal (Read-only) */}
      <Modal
        open={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title="Detail Catatan Audit Log"
        description="Data ini bersifat permanen (append-only) dan tidak dapat diubah atau dihapus."
        className="max-w-2xl"
      >
        {selectedLog ? (
          <div className="space-y-5">
            <dl className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3.5 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted-foreground">Waktu Tercatat</dt>
                <dd className="mt-0.5 font-medium text-foreground tabular-nums">
                  {toJakartaParts(selectedLog.timestamp).dateDisplay} ·{" "}
                  {toJakartaParts(selectedLog.timestamp).timeDisplay}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Aktor</dt>
                <dd className="mt-0.5 flex flex-wrap items-center gap-2 font-medium text-foreground">
                  <span>{selectedLog.actorName}</span>
                  <Badge tone={getActorRoleMeta(selectedLog.actorRole).tone}>
                    {getActorRoleMeta(selectedLog.actorRole).label}
                  </Badge>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Aktivitas</dt>
                <dd className="mt-1 flex flex-wrap items-center gap-2">
                  <Badge tone={ACTION_META[selectedLog.action]?.tone ?? "neutral"}>
                    {ACTION_META[selectedLog.action]?.label ?? selectedLog.action}
                  </Badge>
                  <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                    {selectedLog.action}
                  </code>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Target</dt>
                <dd className="mt-0.5 text-foreground">
                  <span className="font-medium">
                    {TARGET_TYPE_LABEL[selectedLog.targetType] ?? selectedLog.targetType}
                  </span>
                  {selectedLog.targetId ? (
                    <span className="mt-0.5 block break-all font-mono text-xs text-muted-foreground">
                      {selectedLog.targetId}
                    </span>
                  ) : null}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted-foreground">Ringkasan</dt>
                <dd className="mt-0.5 font-medium text-foreground">{selectedLog.summary}</dd>
              </div>
            </dl>

            {changedFields.length > 0 ? (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Field yang Berubah
                </h3>
                <div className="overflow-x-auto rounded-lg border border-border">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 font-medium">Field</th>
                        <th className="px-3 py-2 font-medium">Sebelum</th>
                        <th className="px-3 py-2 font-medium">Sesudah</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {changedFields.map((row) => (
                        <tr key={row.field}>
                          <td className="px-3 py-2 font-mono font-medium text-foreground">
                            {row.field}
                          </td>
                          <td className="px-3 py-2 font-mono text-status-danger-fg">
                            {row.before}
                          </td>
                          <td className="px-3 py-2 font-mono text-status-positive-fg">
                            {row.after}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            {selectedLog.beforeValue || selectedLog.afterValue ? (
              <div className="grid gap-3 md:grid-cols-2">
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Nilai Sebelum (beforeValue)
                  </h3>
                  {selectedLog.beforeValue ? (
                    <pre className="max-h-60 overflow-auto rounded-lg border border-border bg-muted/40 p-3 font-mono text-xs text-foreground">
                      {JSON.stringify(selectedLog.beforeValue, null, 2)}
                    </pre>
                  ) : (
                    <div className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
                      Tidak ada nilai sebelumnya (entitas baru atau aksi tanpa snapshot awal).
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Nilai Sesudah (afterValue)
                  </h3>
                  {selectedLog.afterValue ? (
                    <pre className="max-h-60 overflow-auto rounded-lg border border-border bg-muted/40 p-3 font-mono text-xs text-foreground">
                      {JSON.stringify(selectedLog.afterValue, null, 2)}
                    </pre>
                  ) : (
                    <div className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
                      Tidak ada nilai sesudah (entitas dihapus atau aksi tanpa snapshot akhir).
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                Catatan aktivitas ini tidak memiliki payload perubahan sebelum/sesudah.
              </div>
            )}

            <div className="flex justify-end border-t border-border pt-3">
              <Button variant="outline" onClick={() => setSelectedLog(null)}>
                Tutup
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
