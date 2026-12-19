import { createFileRoute, redirect } from "@tanstack/react-router";
import { AlertCircle, Edit3, KeyRound, Loader2, Plus, Power, Search } from "lucide-react";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { ActiveStatusBadge } from "@/components/shared/status-badges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import type { AccountStatus, UserRole } from "@/lib/db/schema";
import {
  createCommitteeFn,
  listCommitteesFn,
  resetCommitteePasswordFn,
  setCommitteeStatusFn,
  updateCommitteeFn,
} from "@/lib/server/committees.functions";
import { hasPermission } from "@/modules/auth-access/permissions";
import type { CommitteeRecord } from "@/modules/committees/types";

export const Route = createFileRoute("/_app/committees")({
  beforeLoad: ({ context }) => {
    if (!hasPermission(context.actor.role, "committee:read")) {
      throw redirect({ to: "/dashboard" });
    }
  },
  loader: async () => listCommitteesFn({ data: {} }),
  component: CommitteesPage,
});

function CommitteesPage() {
  const initialItems = Route.useLoaderData();
  const [items, setItems] = useState<CommitteeRecord[]>(initialItems);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"" | UserRole>("");
  const [statusFilter, setStatusFilter] = useState<"" | AccountStatus>("");

  useEffect(() => {
    setItems(initialItems);
  }, [initialItems]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (roleFilter && item.role !== roleFilter) return false;
      if (statusFilter && item.accountStatus !== statusFilter) return false;
      if (
        q &&
        !item.fullName.toLowerCase().includes(q) &&
        !item.email.toLowerCase().includes(q) &&
        !(item.username ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [items, search, roleFilter, statusFilter]);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; message: string } | null>(
    null,
  );

  // Create / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CommitteeRecord | null>(null);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [role, setRole] = useState<UserRole>("panitia");
  const [password, setPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Reset Password modal
  const [resetTarget, setResetTarget] = useState<CommitteeRecord | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetError, setResetError] = useState<string | null>(null);
  const [isResetting, setIsResetting] = useState(false);

  function openCreate() {
    setEditing(null);
    setFullName("");
    setEmail("");
    setUsername("");
    setRole("panitia");
    setPassword("");
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(item: CommitteeRecord) {
    setEditing(item);
    setFullName(item.fullName);
    setEmail(item.email);
    setUsername(item.username ?? "");
    setRole(item.role);
    setPassword("");
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving) return;

    setFormError(null);
    setIsSaving(true);
    try {
      const result = editing
        ? await updateCommitteeFn({
            data: {
              id: editing.id,
              data: {
                fullName: fullName.trim(),
                email: email.trim(),
                username: username.trim() || null,
                role,
              },
            },
          })
        : await createCommitteeFn({
            data: {
              fullName: fullName.trim(),
              email: email.trim(),
              username: username.trim() || undefined,
              role,
              password,
            },
          });

      if (!result.ok) {
        setFormError(result.message);
        return;
      }

      setModalOpen(false);
      setItems((prev) =>
        editing
          ? prev.map((item) => (item.id === result.data.id ? result.data : item))
          : [result.data, ...prev],
      );
      setFeedback({
        tone: "success",
        message: editing
          ? `Akun ${result.data.fullName} diperbarui.`
          : `Akun ${result.data.role} untuk ${result.data.fullName} dibuat.`,
      });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleToggleStatus(item: CommitteeRecord) {
    const nextStatus: AccountStatus = item.accountStatus === "active" ? "inactive" : "active";
    setItems((prev) =>
      prev.map((row) => (row.id === item.id ? { ...row, accountStatus: nextStatus } : row)),
    );
    const result = await setCommitteeStatusFn({
      data: { id: item.id, accountStatus: nextStatus },
    });
    if (!result.ok) {
      setItems((prev) =>
        prev.map((row) =>
          row.id === item.id ? { ...row, accountStatus: item.accountStatus } : row,
        ),
      );
      setFeedback({ tone: "error", message: result.message });
      return;
    }
    setFeedback({
      tone: "success",
      message: `Akun ${item.fullName} kini berstatus ${nextStatus === "active" ? "Aktif" : "Nonaktif"}.`,
    });
  }

  async function handleResetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!resetTarget || isResetting) return;

    setResetError(null);
    setIsResetting(true);
    try {
      const result = await resetCommitteePasswordFn({
        data: { id: resetTarget.id, newPassword },
      });
      if (!result.ok) {
        setResetError(result.message);
        return;
      }
      setResetTarget(null);
      setNewPassword("");
      setFeedback({
        tone: "success",
        message: `Password untuk ${resetTarget.fullName} telah direset dan sesi lama dicabut.`,
      });
    } finally {
      setIsResetting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Committee Management
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Kelola akun Admin dan Panitia, status aktif/nonaktif, dan reset kredensial.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Tambah Committee</span>
        </Button>
      </div>

      {feedback ? (
        <div
          role={feedback.tone === "error" ? "alert" : "status"}
          className={
            feedback.tone === "error"
              ? "rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
              : "rounded-lg border border-primary/25 bg-accent/70 px-4 py-3 text-sm text-accent-foreground"
          }
        >
          {feedback.message}
        </div>
      ) : null}

      <section className="rounded-xl border border-border bg-card p-4 shadow-2xs">
        <div className="grid gap-3 md:grid-cols-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              aria-label="Cari nama, email, atau username"
              placeholder="Cari nama, email, atau username…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-10"
            />
          </div>
          <Select
            aria-label="Filter role"
            value={roleFilter}
            onChange={(event) => setRoleFilter(event.target.value as "" | UserRole)}
          >
            <option value="">Semua Role</option>
            <option value="admin">Admin</option>
            <option value="panitia">Panitia</option>
          </Select>
          <Select
            aria-label="Filter status akun"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as "" | AccountStatus)}
          >
            <option value="">Semua Status</option>
            <option value="active">Aktif</option>
            <option value="inactive">Nonaktif</option>
          </Select>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-border bg-card shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Nama Lengkap</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Username</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                    Tidak ada akun Committee yang cocok dengan filter.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => (
                  <tr key={item.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-medium text-foreground">{item.fullName}</td>
                    <td className="px-4 py-3 text-muted-foreground">{item.email}</td>
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                      {item.username ?? "—"}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        tone={item.role === "admin" ? "info" : "neutral"}
                        className="capitalize"
                      >
                        {item.role}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <ActiveStatusBadge status={item.accountStatus} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEdit(item)}
                          aria-label={`Edit ${item.fullName}`}
                          title="Edit akun"
                        >
                          <Edit3 className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setResetTarget(item);
                            setNewPassword("");
                            setResetError(null);
                          }}
                          aria-label={`Reset password ${item.fullName}`}
                          title="Reset password"
                        >
                          <KeyRound className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void handleToggleStatus(item)}
                          aria-label={
                            item.accountStatus === "active"
                              ? `Nonaktifkan ${item.fullName}`
                              : `Aktifkan ${item.fullName}`
                          }
                          title={
                            item.accountStatus === "active" ? "Nonaktifkan akun" : "Aktifkan akun"
                          }
                        >
                          <Power className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Create / Edit Committee Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit Akun Committee" : "Tambah Akun Committee"}
        description={
          editing
            ? "Perbarui profil atau role pengguna."
            : "Password akan di-hash menggunakan WebCrypto PBKDF2 di server."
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

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="c-name">Nama Lengkap</Label>
            <Input
              id="c-name"
              placeholder="Panitia Lapangan 2"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="c-email">Email</Label>
            <Input
              id="c-email"
              type="email"
              spellCheck={false}
              placeholder="panitia2@gensus.local"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="c-username">Username (Opsional)</Label>
              <Input
                id="c-username"
                spellCheck={false}
                placeholder="panitia2"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="c-role">Role</Label>
              <Select
                id="c-role"
                value={role}
                onChange={(event) => setRole(event.target.value as UserRole)}
              >
                <option value="panitia">Panitia</option>
                <option value="admin">Admin</option>
              </Select>
            </div>
          </div>

          {!editing ? (
            <div className="space-y-1.5">
              <Label htmlFor="c-password">Password Awal</Label>
              <Input
                id="c-password"
                type="password"
                autoComplete="new-password"
                placeholder="Minimal 8 karakter"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </div>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" aria-disabled={isSaving ? "true" : undefined}>
              {isSaving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              <span>{editing ? "Simpan Perubahan" : "Buat Akun"}</span>
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title="Reset Password"
        description={
          resetTarget
            ? `Atur password baru untuk ${resetTarget.fullName}. Semua sesi aktif akun ini akan dicabut.`
            : undefined
        }
      >
        {resetError ? (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{resetError}</span>
          </div>
        ) : null}

        <form onSubmit={handleResetPassword} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="c-new-password">Password Baru</Label>
            <Input
              id="c-new-password"
              type="password"
              autoComplete="new-password"
              placeholder="Minimal 8 karakter"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              required
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setResetTarget(null)}>
              Batal
            </Button>
            <Button type="submit" aria-disabled={isResetting ? "true" : undefined}>
              {isResetting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              <span>Simpan Password Baru</span>
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
