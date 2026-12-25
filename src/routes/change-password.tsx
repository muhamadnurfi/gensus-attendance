import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { clearCachedClientActor, setCachedClientActor } from "@/lib/auth/actor-cache";
import { changeOwnPasswordFn, getCurrentActorFn } from "@/lib/auth/session.functions";
import { signOut } from "@/modules/auth-access/client";

export const Route = createFileRoute("/change-password")({
  beforeLoad: async () => {
    // Always verify live against PostgreSQL so the mandatory reset gate cannot be bypassed.
    const actor = await getCurrentActorFn();
    if (!actor) {
      clearCachedClientActor();
      throw redirect({ to: "/login" });
    }
    if (!actor.mustChangePassword) {
      setCachedClientActor(actor);
      throw redirect({ to: "/dashboard" });
    }
    setCachedClientActor(actor);
    return { actor };
  },
  component: ChangePasswordPage,
});

interface FieldErrors {
  currentPassword?: string;
  newPassword?: string;
  confirmPassword?: string;
}

function ChangePasswordPage() {
  const { actor } = Route.useRouteContext();
  const navigate = useNavigate();

  const currentPasswordRef = useRef<HTMLInputElement>(null);
  const newPasswordRef = useRef<HTMLInputElement>(null);
  const confirmPasswordRef = useRef<HTMLInputElement>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [hydrated, setHydrated] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    setHydrated(true);
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending || successMessage) {
      return;
    }

    const nextErrors: FieldErrors = {};

    if (!currentPassword) {
      nextErrors.currentPassword = "Masukkan password sementara saat ini.";
    }
    if (!newPassword) {
      nextErrors.newPassword = "Masukkan password baru Anda.";
    } else if (newPassword.length < 8) {
      nextErrors.newPassword = "Password baru minimal 8 karakter.";
    } else if (newPassword.length > 128) {
      nextErrors.newPassword = "Password baru maksimal 128 karakter.";
    } else if (currentPassword && newPassword === currentPassword) {
      nextErrors.newPassword = "Password baru tidak boleh sama dengan password saat ini.";
    }

    if (!confirmPassword) {
      nextErrors.confirmPassword = "Masukkan konfirmasi password baru.";
    } else if (newPassword && confirmPassword !== newPassword) {
      nextErrors.confirmPassword = "Konfirmasi password baru tidak cocok.";
    }

    if (nextErrors.currentPassword || nextErrors.newPassword || nextErrors.confirmPassword) {
      setFieldErrors(nextErrors);
      setFormError(null);
      if (nextErrors.currentPassword) {
        currentPasswordRef.current?.focus();
      } else if (nextErrors.newPassword) {
        newPasswordRef.current?.focus();
      } else if (nextErrors.confirmPassword) {
        confirmPasswordRef.current?.focus();
      }
      return;
    }

    setFieldErrors({});
    setFormError(null);
    setIsPending(true);

    try {
      const result = await changeOwnPasswordFn({
        data: {
          currentPassword,
          newPassword,
          confirmPassword,
        },
      });

      if (!result.ok) {
        setFormError(result.message);
        setIsPending(false);
        return;
      }

      setCachedClientActor(result.data);
      setSuccessMessage("Password berhasil diperbarui. Mengarahkan ke Dashboard…");
      await navigate({ to: "/dashboard", replace: true });
    } catch {
      setFormError("Tidak dapat terhubung ke server. Periksa koneksi Anda dan coba lagi.");
      setIsPending(false);
    }
  }

  async function handleLogout() {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      clearCachedClientActor();
      await signOut();
      await navigate({ to: "/login", replace: true });
    } finally {
      setIsLoggingOut(false);
    }
  }

  return (
    <main className="eco-shell-canvas relative flex min-h-dvh w-full max-w-full flex-col justify-between overflow-x-clip bg-background px-4 py-6 sm:px-6 sm:py-10">
      {/* Brand Header */}
      <header className="mx-auto flex w-full max-w-[460px] items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#191C21] text-brand shadow-xs ring-1 ring-inset ring-brand/40">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="leading-tight">
            <p className="eco-display text-lg tracking-tight text-foreground">GENSUS</p>
            <p className="eco-mono-label text-[11px] font-medium text-muted-foreground">
              Attendance System
            </p>
          </div>
        </div>
        <span className="eco-mono-label inline-flex items-center rounded-full border border-status-warning-fg/25 bg-status-warning-bg px-3 py-0.5 text-[11px] font-semibold text-status-warning-fg">
          Wajib Ganti Password
        </span>
      </header>

      {/* Main Card */}
      <section className="eco-surface mx-auto my-6 w-full max-w-[460px] rounded-xl border border-border bg-card p-6 sm:my-8 sm:p-8">
        <div className="space-y-2">
          <p className="eco-mono-label text-xs font-semibold uppercase tracking-widest text-brand-strong">
            Keamanan Akun
          </p>
          <h1 className="eco-display text-2xl tracking-tight text-foreground sm:text-3xl">
            Change Password
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Halo <span className="font-medium text-foreground">{actor.fullName}</span>. Password
            akun Anda telah direset oleh Admin. Buat password baru milik Anda sendiri sebelum
            melanjutkan ke aplikasi.
          </p>
        </div>

        <div
          role="note"
          className="mt-5 flex items-start gap-2.5 rounded-2xl border border-status-warning-fg/20 bg-status-warning-bg px-3.5 py-3 text-xs leading-relaxed text-status-warning-fg"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Anda tidak dapat mengakses Dashboard atau halaman lain sebelum menyelesaikan penggantian
            password sementara ini.
          </span>
        </div>

        {formError ? (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-status-danger-fg/25 bg-status-danger-bg px-3.5 py-3 text-sm text-status-danger-fg"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        ) : null}

        {successMessage ? (
          <output
            aria-live="polite"
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-status-positive-fg/25 bg-status-positive-bg px-3.5 py-3 text-sm text-status-positive-fg"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{successMessage}</span>
          </output>
        ) : null}

        <form
          method="post"
          data-hydrated={hydrated ? "true" : "false"}
          onSubmit={handleSubmit}
          noValidate
          className="mt-5 space-y-4"
        >
          {/* Current / Temporary Password */}
          <div className="space-y-1.5">
            <Label htmlFor="cp-current-password">Current Password</Label>
            <div className="relative">
              <KeyRound
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                ref={currentPasswordRef}
                id="cp-current-password"
                name="currentPassword"
                type={showCurrent ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Masukkan password sementara dari Admin"
                value={currentPassword}
                disabled={isPending || Boolean(successMessage)}
                onChange={(event) => {
                  setCurrentPassword(event.target.value);
                  if (fieldErrors.currentPassword) {
                    setFieldErrors((prev) => ({ ...prev, currentPassword: undefined }));
                  }
                }}
                aria-invalid={fieldErrors.currentPassword ? "true" : undefined}
                aria-describedby={
                  fieldErrors.currentPassword ? "cp-current-password-error" : undefined
                }
                className="h-11 rounded-lg pr-11 pl-10"
                required
              />
              <button
                type="button"
                onClick={() => setShowCurrent((prev) => !prev)}
                aria-label={
                  showCurrent ? "Sembunyikan current password" : "Tampilkan current password"
                }
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {showCurrent ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {fieldErrors.currentPassword ? (
              <p
                id="cp-current-password-error"
                className="flex items-center gap-1.5 text-xs text-destructive"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{fieldErrors.currentPassword}</span>
              </p>
            ) : null}
          </div>

          {/* New Password */}
          <div className="space-y-1.5">
            <Label htmlFor="cp-new-password">New Password</Label>
            <div className="relative">
              <Lock
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                ref={newPasswordRef}
                id="cp-new-password"
                name="newPassword"
                type={showNew ? "text" : "password"}
                autoComplete="new-password"
                placeholder="Minimal 8 karakter"
                value={newPassword}
                disabled={isPending || Boolean(successMessage)}
                onChange={(event) => {
                  setNewPassword(event.target.value);
                  if (fieldErrors.newPassword) {
                    setFieldErrors((prev) => ({ ...prev, newPassword: undefined }));
                  }
                }}
                aria-invalid={fieldErrors.newPassword ? "true" : undefined}
                aria-describedby="cp-new-password-hint"
                className="h-11 rounded-lg pr-11 pl-10"
                required
              />
              <button
                type="button"
                onClick={() => setShowNew((prev) => !prev)}
                aria-label={showNew ? "Sembunyikan new password" : "Tampilkan new password"}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {showNew ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {fieldErrors.newPassword ? (
              <p
                id="cp-new-password-hint"
                className="flex items-center gap-1.5 text-xs text-destructive"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{fieldErrors.newPassword}</span>
              </p>
            ) : (
              <p id="cp-new-password-hint" className="text-xs text-muted-foreground">
                Gunakan minimal 8 karakter dan berbeda dari password sementara.
              </p>
            )}
          </div>

          {/* Confirm New Password */}
          <div className="space-y-1.5">
            <Label htmlFor="cp-confirm-password">Confirm New Password</Label>
            <div className="relative">
              <Lock
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                ref={confirmPasswordRef}
                id="cp-confirm-password"
                name="confirmPassword"
                type={showConfirm ? "text" : "password"}
                autoComplete="new-password"
                placeholder="Ketik ulang password baru"
                value={confirmPassword}
                disabled={isPending || Boolean(successMessage)}
                onChange={(event) => {
                  setConfirmPassword(event.target.value);
                  if (fieldErrors.confirmPassword) {
                    setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                  }
                }}
                aria-invalid={fieldErrors.confirmPassword ? "true" : undefined}
                aria-describedby={
                  fieldErrors.confirmPassword ? "cp-confirm-password-error" : undefined
                }
                className="h-11 rounded-lg pr-11 pl-10"
                required
              />
              <button
                type="button"
                onClick={() => setShowConfirm((prev) => !prev)}
                aria-label={
                  showConfirm
                    ? "Sembunyikan confirm new password"
                    : "Tampilkan confirm new password"
                }
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {showConfirm ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {fieldErrors.confirmPassword ? (
              <p
                id="cp-confirm-password-error"
                className="flex items-center gap-1.5 text-xs text-destructive"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{fieldErrors.confirmPassword}</span>
              </p>
            ) : null}
          </div>

          <Button
            type="submit"
            size="lg"
            aria-disabled={isPending || successMessage ? "true" : undefined}
            className="mt-2 h-11 w-full"
          >
            {isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            <span>{isPending ? "Menyimpan Password…" : "Simpan Password Baru"}</span>
            {!isPending ? <ArrowRight className="h-4 w-4" aria-hidden="true" /> : null}
          </Button>
        </form>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-4 text-xs text-muted-foreground">
          <span className="eco-mono-label truncate">
            {actor.email} · <span className="capitalize">{actor.role}</span>
          </span>
          <Button
            variant="ghost"
            size="sm"
            aria-disabled={isLoggingOut ? "true" : undefined}
            onClick={() => void handleLogout()}
            className="h-8 px-2.5 text-xs text-muted-foreground hover:text-destructive"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isLoggingOut ? "Keluar…" : "Keluar"}</span>
          </Button>
        </div>
      </section>

      {/* Footer */}
      <footer className="mx-auto flex w-full max-w-[460px] flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span>GENSUS · Generus Siap Untuk Sabilillah</span>
        <span className="eco-mono-label inline-flex items-center gap-1">
          <Lock className="h-3 w-3 text-brand-strong" aria-hidden="true" />
          <span>PBKDF2-SHA256</span>
        </span>
      </footer>
    </main>
  );
}
