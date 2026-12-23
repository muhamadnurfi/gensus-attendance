import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertCircle,
  Edit3,
  Eye,
  Loader2,
  MoreHorizontal,
  Plus,
  Power,
  QrCode,
  Search,
  Trash2,
} from "lucide-react";
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EcoAvatarChip, EcoCardHeader, EcoTableCard } from "@/components/shared/eco-table";
import { FeedbackBanner } from "@/components/shared/feedback-banner";
import { PageHeader } from "@/components/shared/page-header";
import { QrCard } from "@/components/shared/qr-card";
import { ActiveStatusBadge } from "@/components/shared/status-badges";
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
import type { ParticipantStatus } from "@/lib/db/schema";
import { formatGroupDisplay } from "@/lib/format-date";
import {
  createParticipantFn,
  deleteParticipantFn,
  listParticipantsFn,
  regenerateParticipantQrFn,
  setParticipantStatusFn,
  updateParticipantFn,
} from "@/lib/server/participants.functions";
import { hasPermission } from "@/modules/auth-access/permissions";
import {
  formatBatchLabel,
  type ParticipantListResult,
  type ParticipantRecord,
} from "@/modules/participants/types";

const DISPLAY_PAGE_SIZE = 20;

export const Route = createFileRoute("/_app/participants/")({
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
  const activeCount = useMemo(
    () =>
      (isCompleteDataset ? filteredAllItems : data.items).filter((i) => i.status === "active")
        .length,
    [isCompleteDataset, filteredAllItems, data.items],
  );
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
        description="Master data peserta pengajian GENSUS. Klik nama atau ikon profil untuk melihat Participant Profile & Attendance History."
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
      <section className="eco-surface rounded-xl border border-border bg-card p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-6">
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
            value={batchFilter || SELECT_ALL_VALUE}
            onValueChange={(value) => setBatchFilter(value === SELECT_ALL_VALUE ? "" : value)}
          >
            <SelectTrigger aria-label="Filter Batch">
              <SelectValue placeholder="Semua Batch" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SELECT_ALL_VALUE}>Semua Batch</SelectItem>
              {data.filterOptions.batches.map((batch) => (
                <SelectItem key={batch} value={String(batch)}>
                  {formatBatchLabel(batch)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={groupFilter || SELECT_ALL_VALUE}
            onValueChange={(value) => setGroupFilter(value === SELECT_ALL_VALUE ? "" : value)}
          >
            <SelectTrigger aria-label="Filter Kelompok">
              <SelectValue placeholder="Semua Kelompok" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SELECT_ALL_VALUE}>Semua Kelompok</SelectItem>
              {data.filterOptions.groups.map((group) => (
                <SelectItem key={group} value={group}>
                  {group}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={villageFilter || SELECT_ALL_VALUE}
            onValueChange={(value) => setVillageFilter(value === SELECT_ALL_VALUE ? "" : value)}
          >
            <SelectTrigger aria-label="Filter Desa">
              <SelectValue placeholder="Semua Desa" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SELECT_ALL_VALUE}>Semua Desa</SelectItem>
              {data.filterOptions.villages.map((village) => (
                <SelectItem key={village} value={village}>
                  {village}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={statusFilter || SELECT_ALL_VALUE}
            onValueChange={(value) =>
              setStatusFilter(value === SELECT_ALL_VALUE ? "" : (value as ParticipantStatus))
            }
          >
            <SelectTrigger aria-label="Filter Status">
              <SelectValue placeholder="Semua Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={SELECT_ALL_VALUE}>Semua Status</SelectItem>
              <SelectItem value="active">Aktif</SelectItem>
              <SelectItem value="inactive">Nonaktif</SelectItem>
            </SelectContent>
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

      {/* Eco-Tech Pill-Row Participant Table */}
      <EcoTableCard>
        <EcoCardHeader
          title="Daftar Participant"
          description="Klik nama peserta atau ikon mata untuk membuka profil dan riwayat kehadiran."
          stats={[
            { value: effectiveTotal, label: "Total participant" },
            ...(isCompleteDataset ? [{ value: activeCount, label: "Peserta aktif" }] : []),
          ]}
        />

        <div className="mt-5 overflow-x-auto">
          <table className="eco-pill-table min-w-[760px] text-sm">
            <thead>
              <tr>
                <th>Participant</th>
                <th>Batch</th>
                <th>Kelompok</th>
                <th>Desa</th>
                <th>Status</th>
                <th className="text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && visibleItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-muted-foreground">
                    Memuat data Participant…
                  </td>
                </tr>
              ) : visibleItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center">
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
                  <tr key={item.id}>
                    <td>
                      <div className="flex min-w-0 items-center gap-3">
                        <EcoAvatarChip name={item.fullName} />
                        <div className="min-w-0">
                          <Link
                            to="/participants/$participantId"
                            params={{ participantId: item.id }}
                            className="block truncate rounded-sm font-semibold text-foreground hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {item.fullName}
                          </Link>
                          <p className="eco-mono-label truncate text-xs text-muted-foreground">
                            {item.participantId}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td>
                      <Badge tone="neutral">{formatBatchLabel(item.batch)}</Badge>
                    </td>
                    <td className="text-foreground/90">{formatGroupDisplay(item.group)}</td>
                    <td className="text-muted-foreground">{item.village}</td>
                    <td>
                      <ActiveStatusBadge status={item.status} />
                    </td>
                    <td>
                      <div className="flex items-center justify-end">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Aksi untuk ${item.fullName}`}
                              title="Menu aksi"
                              className="h-9 w-9 rounded-full p-0 text-muted-foreground hover:bg-accent hover:text-foreground data-[state=open]:bg-accent data-[state=open]:text-foreground"
                            >
                              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-52">
                            <DropdownMenuLabel className="truncate font-medium text-foreground">
                              {item.fullName}
                            </DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem asChild>
                              <Link
                                to="/participants/$participantId"
                                params={{ participantId: item.id }}
                              >
                                <Eye aria-hidden="true" />
                                <span>Lihat Profil &amp; Riwayat</span>
                              </Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setQrParticipant(item)}>
                              <QrCode aria-hidden="true" />
                              <span>Lihat QR Code</span>
                            </DropdownMenuItem>
                            {canManage ? (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onSelect={() => openEditModal(item)}>
                                  <Edit3 aria-hidden="true" />
                                  <span>Edit Participant</span>
                                </DropdownMenuItem>
                                <DropdownMenuItem onSelect={() => void handleToggleStatus(item)}>
                                  <Power aria-hidden="true" />
                                  <span>
                                    {item.status === "active" ? "Nonaktifkan" : "Aktifkan"}
                                  </span>
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  variant="destructive"
                                  onSelect={() => handleDelete(item)}
                                >
                                  <Trash2 aria-hidden="true" />
                                  <span>Hapus Participant</span>
                                </DropdownMenuItem>
                              </>
                            ) : null}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-4 text-xs text-muted-foreground">
            <span className="eco-mono-label tabular-nums">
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
      </EcoTableCard>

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
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
