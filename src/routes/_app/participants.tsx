import { createFileRoute } from "@tanstack/react-router";
import {
  AlertCircle,
  Edit3,
  Eye,
  Loader2,
  Plus,
  Power,
  QrCode,
  Search,
  Trash2,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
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
import type { ParticipantStatus } from "@/lib/db/schema";
import { formatDateDdMmYyyy, formatGroupDisplay, formatSessionTimeRange } from "@/lib/format-date";
import {
  createParticipantFn,
  deleteParticipantFn,
  getParticipantDetailFn,
  listParticipantsFn,
  regenerateParticipantQrFn,
  setParticipantStatusFn,
  updateParticipantFn,
} from "@/lib/server/participants.functions";
import { hasPermission } from "@/modules/auth-access/permissions";
import {
  formatBatchLabel,
  type ParticipantDetailResult,
  type ParticipantListResult,
  type ParticipantRecord,
} from "@/modules/participants/types";
import { formatAttendanceRate } from "@/modules/reports/metrics";

const DISPLAY_PAGE_SIZE = 20;

export const Route = createFileRoute("/_app/participants")({
  // Load up to 100 rows upfront so normal org sizes get instant 0 ms client-side filtering & pagination.
  loader: async () => listParticipantsFn({ data: { page: 1, pageSize: 100 } }),
  component: ParticipantsPage,
});

function ParticipantsPage() {
  const initialData = Route.useLoaderData();
  const { actor } = Route.useRouteContext();
  const canManage = hasPermission(actor.role, "participant:manage");
  const canRegenerateQr = hasPermission(actor.role, "participant:qr:manage");

  const [data, setData] = useState<ParticipantListResult>(initialData);
  const [isCompleteDataset, setIsCompleteDataset] = useState(
    initialData.total <= initialData.items.length,
  );

  useEffect(() => {
    setData(initialData);
    setIsCompleteDataset(initialData.total <= initialData.items.length);
  }, [initialData]);
  const [search, setSearch] = useState("");
  const [batchFilter, setBatchFilter] = useState("");
  const [groupFilter, setGroupFilter] = useState("");
  const [villageFilter, setVillageFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | ParticipantStatus>("");
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; message: string } | null>(
    null,
  );

  // Create/Edit Modal
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editing, setEditing] = useState<ParticipantRecord | null>(null);
  const [formParticipantId, setFormParticipantId] = useState("");
  const [formFullName, setFormFullName] = useState("");
  const [formBatch, setFormBatch] = useState("1");
  const [formGroup, setFormGroup] = useState("");
  const [formVillage, setFormVillage] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // QR Modal
  const [qrParticipant, setQrParticipant] = useState<ParticipantRecord | null>(null);
  const [isRegeneratingQr, setIsRegeneratingQr] = useState(false);

  // Detail & History Modal
  const [detailData, setDetailData] = useState<ParticipantDetailResult | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);

  const reload = useCallback(
    async (targetPage = 1) => {
      setIsLoading(true);
      try {
        const fresh = await listParticipantsFn({
          data: {
            page: targetPage,
            pageSize: DISPLAY_PAGE_SIZE,
            search: search.trim() || undefined,
            batch: batchFilter ? Number.parseInt(batchFilter, 10) : undefined,
            group: groupFilter || undefined,
            village: villageFilter || undefined,
            status: statusFilter || undefined,
          },
        });
        setData(fresh);
      } finally {
        setIsLoading(false);
      }
    },
    [search, batchFilter, groupFilter, villageFilter, statusFilter],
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
      void reload(1);
    }, delay);
    return () => clearTimeout(timer);
  }, [isCompleteDataset, reload, search]);

  function openCreateModal() {
    setEditing(null);
    setFormParticipantId("");
    setFormFullName("");
    setFormBatch("1");
    setFormGroup("");
    setFormVillage("");
    setFormError(null);
    setFormModalOpen(true);
  }

  function openEditModal(record: ParticipantRecord) {
    setEditing(record);
    setFormParticipantId(record.participantId);
    setFormFullName(record.fullName);
    setFormBatch(String(record.batch));
    setFormGroup(record.group ?? "");
    setFormVillage(record.village);
    setFormError(null);
    setFormModalOpen(true);
  }

  async function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving) return;

    const parsedBatch = Number.parseInt(formBatch.trim(), 10);
    if (!Number.isInteger(parsedBatch) || parsedBatch < 1 || parsedBatch > 999) {
      setFormError("Batch harus berupa angka bulat antara 1 hingga 999.");
      return;
    }

    setFormError(null);
    setIsSaving(true);
    try {
      const result = editing
        ? await updateParticipantFn({
            data: {
              id: editing.id,
              data: {
                participantId: formParticipantId.trim(),
                fullName: formFullName.trim(),
                batch: parsedBatch,
                group: formGroup.trim() || null,
                village: formVillage.trim(),
              },
            },
          })
        : await createParticipantFn({
            data: {
              participantId: formParticipantId.trim() || undefined,
              fullName: formFullName.trim(),
              batch: parsedBatch,
              group: formGroup.trim() || null,
              village: formVillage.trim(),
            },
          });

      if (!result.ok) {
        setFormError(result.message);
        return;
      }

      setFormModalOpen(false);
      setData((prev) => {
        const nextBatches = prev.filterOptions.batches.includes(result.data.batch)
          ? prev.filterOptions.batches
          : [...prev.filterOptions.batches, result.data.batch].sort((a, b) => a - b);
        const savedGroup = result.data.group;
        const nextGroups =
          savedGroup && !prev.filterOptions.groups.includes(savedGroup)
            ? [...prev.filterOptions.groups, savedGroup].sort((a, b) => a.localeCompare(b))
            : prev.filterOptions.groups;
        const nextVillages = prev.filterOptions.villages.includes(result.data.village)
          ? prev.filterOptions.villages
          : [...prev.filterOptions.villages, result.data.village].sort((a, b) =>
              a.localeCompare(b),
            );
        const filterOptions = {
          batches: nextBatches,
          groups: nextGroups,
          villages: nextVillages,
        };

        if (editing) {
          return {
            ...prev,
            filterOptions,
            items: prev.items.map((item) => (item.id === result.data.id ? result.data : item)),
          };
        }

        return {
          ...prev,
          filterOptions,
          total: prev.total + 1,
          items: isCompleteDataset
            ? [result.data, ...prev.items]
            : [result.data, ...prev.items].slice(0, prev.pageSize),
        };
      });
      setFeedback({
        tone: "success",
        message: editing
          ? `Data Participant ${result.data.fullName} diperbarui.`
          : `Participant ${result.data.participantId} (${result.data.fullName}) ditambahkan.`,
      });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleToggleStatus(record: ParticipantRecord) {
    const nextStatus: ParticipantStatus = record.status === "active" ? "inactive" : "active";
    setData((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === record.id ? { ...item, status: nextStatus } : item,
      ),
    }));
    const result = await setParticipantStatusFn({
      data: { id: record.id, status: nextStatus },
    });
    if (!result.ok) {
      setData((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.id === record.id ? { ...item, status: record.status } : item,
        ),
      }));
      setFeedback({ tone: "error", message: result.message });
      return;
    }
    setFeedback({
      tone: "success",
      message: `Participant ${record.fullName} kini berstatus ${nextStatus === "active" ? "Aktif" : "Nonaktif"}.`,
    });
  }

  async function handleRegenerateQr() {
    if (!qrParticipant || isRegeneratingQr) return;
    setIsRegeneratingQr(true);
    try {
      const result = await regenerateParticipantQrFn({ data: qrParticipant.id });
      if (!result.ok) {
        setFeedback({ tone: "error", message: result.message });
        return;
      }
      setQrParticipant(result.data);
      setData((prev) => ({
        ...prev,
        items: prev.items.map((item) => (item.id === result.data.id ? result.data : item)),
      }));
      setFeedback({
        tone: "success",
        message: `QR Token untuk ${result.data.fullName} diregenerasi. Token lama kini tidak berlaku.`,
      });
    } finally {
      setIsRegeneratingQr(false);
    }
  }

  // Delete confirmation dialog state (replaces native window.confirm)
  const [deleteTarget, setDeleteTarget] = useState<ParticipantRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  async function confirmDeleteParticipant() {
    if (!deleteTarget || isDeleting) return;
    const record = deleteTarget;
    setIsDeleting(true);
    try {
      const result = await deleteParticipantFn({ data: record.id });
      if (!result.ok) {
        setDeleteTarget(null);
        setFeedback({ tone: "error", message: result.message });
        return;
      }
      setDeleteTarget(null);
      setData((prev) => ({
        ...prev,
        total: Math.max(0, prev.total - 1),
        items: prev.items.filter((item) => item.id !== record.id),
      }));
      setFeedback({
        tone: "success",
        message: `Participant ${record.fullName} dihapus.`,
      });
    } finally {
      setIsDeleting(false);
    }
  }

  function handleDelete(record: ParticipantRecord) {
    setDeleteTarget(record);
  }

  async function openDetailModal(id: string) {
    setIsLoadingDetail(true);
    try {
      const detail = await getParticipantDetailFn({ data: id });
      setDetailData(detail);
    } finally {
      setIsLoadingDetail(false);
    }
  }

  const filteredAllItems = useMemo(() => {
    if (!isCompleteDataset) {
      return data.items;
    }
    const q = search.trim().toLowerCase();
    const parsedBatchFilter = batchFilter ? Number.parseInt(batchFilter, 10) : null;
    return data.items.filter((item) => {
      if (parsedBatchFilter !== null && item.batch !== parsedBatchFilter) return false;
      if (groupFilter && item.group !== groupFilter) return false;
      if (villageFilter && item.village !== villageFilter) return false;
      if (statusFilter && item.status !== statusFilter) return false;
      if (
        q &&
        !item.fullName.toLowerCase().includes(q) &&
        !item.participantId.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [
    isCompleteDataset,
    data.items,
    search,
    batchFilter,
    groupFilter,
    villageFilter,
    statusFilter,
  ]);

  const effectiveTotal = isCompleteDataset ? filteredAllItems.length : data.total;
  const totalPages = Math.max(1, Math.ceil(effectiveTotal / DISPLAY_PAGE_SIZE));
  const visibleItems = useMemo(() => {
    if (!isCompleteDataset) {
      return data.items;
    }
    const start = (page - 1) * DISPLAY_PAGE_SIZE;
    return filteredAllItems.slice(start, start + DISPLAY_PAGE_SIZE);
  }, [isCompleteDataset, data.items, filteredAllItems, page]);

  const hasFilters = Boolean(search || batchFilter || groupFilter || villageFilter || statusFilter);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Participants"
        description="Master data peserta pengajian GENSUS. Participant tidak memiliki akun login."
        actions={
          canManage ? (
            <Button onClick={openCreateModal}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Tambah Participant</span>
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

      {/* Search & Filters */}
      <section className="rounded-xl border border-border bg-card p-4 shadow-2xs">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
          <div className="relative md:col-span-2">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              aria-label="Cari ID atau Nama Participant"
              placeholder="Cari ID (GNS-01) atau nama…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-10"
            />
          </div>

          <Select
            aria-label="Filter Batch"
            value={batchFilter}
            onChange={(event) => setBatchFilter(event.target.value)}
          >
            <option value="">Semua Batch</option>
            {data.filterOptions.batches.map((batch) => (
              <option key={batch} value={String(batch)}>
                {formatBatchLabel(batch)}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter Kelompok"
            value={groupFilter}
            onChange={(event) => setGroupFilter(event.target.value)}
          >
            <option value="">Semua Kelompok</option>
            {data.filterOptions.groups.map((group) => (
              <option key={group} value={group}>
                {group}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter Desa"
            value={villageFilter}
            onChange={(event) => setVillageFilter(event.target.value)}
          >
            <option value="">Semua Desa</option>
            {data.filterOptions.villages.map((village) => (
              <option key={village} value={village}>
                {village}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter Status"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as "" | ParticipantStatus)}
          >
            <option value="">Semua Status</option>
            <option value="active">Aktif</option>
            <option value="inactive">Nonaktif</option>
          </Select>
        </div>

        {hasFilters ? (
          <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
            <span>Menampilkan {effectiveTotal} Participant sesuai filter.</span>
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setBatchFilter("");
                setGroupFilter("");
                setVillageFilter("");
                setStatusFilter("");
              }}
              className="font-medium text-primary hover:underline"
            >
              Reset filter
            </button>
          </div>
        ) : null}
      </section>

      {/* Responsive Table */}
      <section className="overflow-hidden rounded-xl border border-border bg-card shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">Nama Lengkap</th>
                <th className="px-4 py-3">Batch</th>
                <th className="px-4 py-3">Kelompok</th>
                <th className="px-4 py-3">Desa</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading && visibleItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                    Memuat data Participant…
                  </td>
                </tr>
              ) : visibleItems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center">
                    <p className="font-medium text-foreground">Belum ada Participant ditemukan</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {hasFilters
                        ? "Coba ubah kata kunci atau reset filter pencarian."
                        : "Tambahkan Participant pertama untuk mulai mencatat kehadiran."}
                    </p>
                  </td>
                </tr>
              ) : (
                visibleItems.map((item) => (
                  <tr key={item.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-foreground">
                      {item.participantId}
                    </td>
                    <td className="px-4 py-3 font-medium text-foreground">{item.fullName}</td>
                    <td className="px-4 py-3">
                      <Badge tone="neutral">{formatBatchLabel(item.batch)}</Badge>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {formatGroupDisplay(item.group)}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{item.village}</td>
                    <td className="px-4 py-3">
                      <ActiveStatusBadge status={item.status} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void openDetailModal(item.id)}
                          aria-label={`Lihat detail ${item.fullName}`}
                          title="Detail & Riwayat"
                        >
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setQrParticipant(item)}
                          aria-label={`Lihat QR Code ${item.fullName}`}
                          title="Preview & Cetak QR"
                        >
                          <QrCode className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        {canManage ? (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openEditModal(item)}
                              aria-label={`Edit ${item.fullName}`}
                              title="Edit"
                            >
                              <Edit3 className="h-4 w-4" aria-hidden="true" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => void handleToggleStatus(item)}
                              aria-label={
                                item.status === "active"
                                  ? `Nonaktifkan ${item.fullName}`
                                  : `Aktifkan ${item.fullName}`
                              }
                              title={item.status === "active" ? "Nonaktifkan" : "Aktifkan"}
                            >
                              <Power className="h-4 w-4" aria-hidden="true" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => void handleDelete(item)}
                              aria-label={`Hapus ${item.fullName}`}
                              title="Hapus"
                            >
                              <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 ? (
          <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted-foreground">
            <span className="tabular-nums">
              Halaman {page} dari {totalPages} ({effectiveTotal} Participant)
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => {
                  const prev = Math.max(1, page - 1);
                  setPage(prev);
                  if (!isCompleteDataset) {
                    void reload(prev);
                  }
                }}
              >
                Sebelumnya
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => {
                  const next = Math.min(totalPages, page + 1);
                  setPage(next);
                  if (!isCompleteDataset) {
                    void reload(next);
                  }
                }}
              >
                Berikutnya
              </Button>
            </div>
          </div>
        ) : null}
      </section>

      {/* Create / Edit Modal */}
      <Modal
        open={formModalOpen}
        onClose={() => setFormModalOpen(false)}
        title={editing ? "Edit Participant" : "Tambah Participant"}
        description={
          editing
            ? "Perbarui identitas operasional, batch, kelompok, atau desa Participant."
            : "Kosongkan ID Participant jika ingin sistem membuatkan ID otomatis (GNS-01, GNS-02, …)."
        }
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

        <form onSubmit={handleFormSubmit} noValidate className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="p-id">ID Participant {editing ? "" : "(Opsional)"}</Label>
              <Input
                id="p-id"
                placeholder="GNS-09"
                spellCheck={false}
                value={formParticipantId}
                onChange={(event) => setFormParticipantId(event.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="p-batch">Batch</Label>
              <Input
                id="p-batch"
                type="number"
                min={1}
                max={999}
                step={1}
                placeholder="1"
                value={formBatch}
                onChange={(event) => setFormBatch(event.target.value)}
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="p-name">Nama Lengkap</Label>
            <Input
              id="p-name"
              placeholder="Ahmad Fauzan"
              value={formFullName}
              onChange={(event) => setFormFullName(event.target.value)}
              required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="p-group">Kelompok (Opsional)</Label>
              <Input
                id="p-group"
                placeholder="Remaja / kosongkan jika belum ada"
                value={formGroup}
                onChange={(event) => setFormGroup(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="p-village">Desa</Label>
              <Input
                id="p-village"
                placeholder="Desa Utara"
                value={formVillage}
                onChange={(event) => setFormVillage(event.target.value)}
                required
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setFormModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" aria-disabled={isSaving ? "true" : undefined}>
              {isSaving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              <span>{editing ? "Simpan Perubahan" : "Simpan Participant"}</span>
            </Button>
          </div>
        </form>
      </Modal>

      {/* QR Code Preview & Regenerate Modal */}
      <Modal
        open={Boolean(qrParticipant)}
        onClose={() => setQrParticipant(null)}
        title="QR Code Participant"
        description="Gunakan kartu QR ini untuk pemindaian kehadiran pada Session yang berlangsung."
      >
        {qrParticipant ? (
          <QrCard
            participantId={qrParticipant.participantId}
            fullName={qrParticipant.fullName}
            group={qrParticipant.group}
            village={qrParticipant.village}
            qrToken={qrParticipant.qrToken}
            canRegenerate={canRegenerateQr}
            isRegenerating={isRegeneratingQr}
            onRegenerate={() => void handleRegenerateQr()}
          />
        ) : null}
      </Modal>

      {/* Participant Detail & Attendance History Modal */}
      <Modal
        open={Boolean(detailData) || isLoadingDetail}
        onClose={() => setDetailData(null)}
        title={detailData ? detailData.participant.fullName : "Detail Participant"}
        description={
          detailData
            ? [
                detailData.participant.participantId,
                formatBatchLabel(detailData.participant.batch),
                detailData.participant.group,
                detailData.participant.village,
              ]
                .filter(Boolean)
                .join(" · ")
            : undefined
        }
        className="max-w-2xl"
      >
        {isLoadingDetail ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Memuat riwayat kehadiran…
          </p>
        ) : detailData ? (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg bg-muted/50 p-3">
                <p className="text-xs text-muted-foreground">Session Selesai</p>
                <p className="mt-1 text-lg font-semibold tabular-nums">
                  {detailData.summary.completedSessions}
                </p>
              </div>
              <div className="rounded-lg bg-status-positive-bg/60 p-3">
                <p className="text-xs text-status-positive-fg">Present</p>
                <p className="mt-1 text-lg font-semibold text-status-positive-fg tabular-nums">
                  {detailData.summary.present}
                </p>
              </div>
              <div className="rounded-lg bg-muted/50 p-3">
                <p className="text-xs text-muted-foreground">Attendance Rate</p>
                <p className="mt-1 text-lg font-semibold tabular-nums">
                  {formatAttendanceRate(detailData.summary.attendanceRate)}
                </p>
              </div>
              <div className="rounded-lg bg-muted/50 p-3">
                <p className="text-xs text-muted-foreground">Sampai Selesai</p>
                <p className="mt-1 text-lg font-semibold tabular-nums">
                  {detailData.summary.stayedUntilEnd}
                </p>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-foreground">Riwayat Kehadiran</h3>
              {detailData.history.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  Participant belum terdaftar pada Session mana pun.
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-border rounded-lg border border-border">
                  {detailData.history.map((entry) => (
                    <li
                      key={entry.sessionId}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-foreground">{entry.sessionName}</p>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {formatDateDdMmYyyy(entry.sessionDate)} ·{" "}
                          {formatSessionTimeRange(entry.startTime, entry.endTime, {
                            includeZone: false,
                          })}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <AttendanceStatusBadge status={entry.attendanceStatus} />
                        {entry.attendanceStatus === "present" ? (
                          <StayedUntilEndBadge value={entry.stayedUntilEnd} />
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!isDeleting) setDeleteTarget(null);
        }}
        onConfirm={confirmDeleteParticipant}
        title="Hapus Participant"
        description={
          deleteTarget
            ? `Hapus permanen Participant ${deleteTarget.participantId} (${deleteTarget.fullName})? Hanya berhasil jika belum memiliki riwayat Session dan tindakan ini dicatat pada Audit Log.`
            : ""
        }
        confirmLabel="Hapus Participant"
        tone="destructive"
        isPending={isDeleting}
      />
    </div>
  );
}
