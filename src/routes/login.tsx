import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldCheck,
  User,
} from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { LoginShowcase } from "@/components/auth/login-showcase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { clearCachedClientActor } from "@/lib/auth/actor-cache";
import { getCurrentActorFn } from "@/lib/auth/session.functions";
import { signIn } from "@/modules/auth-access/client";

export const Route = createFileRoute("/login")({
  beforeLoad: async () => {
    const actor = await getCurrentActorFn();
    if (actor) {
      throw redirect({ to: "/dashboard" });
    }
  },
  component: LoginPage,
});

interface FieldErrors {
  identifier?: string;
  password?: string;
}

function LoginPage() {
  const navigate = useNavigate();
  const identifierRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setHydrated(true);
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending) {
      return;
    }

    const trimmedIdentifier = identifier.trim();
    const nextErrors: FieldErrors = {};

    if (!trimmedIdentifier) {
      nextErrors.identifier = "Masukkan email atau username akun Anda.";
    }
    if (!password) {
      nextErrors.password = "Masukkan password akun Anda.";
    }

    if (nextErrors.identifier || nextErrors.password) {
      setFieldErrors(nextErrors);
      setFormError(null);
      if (nextErrors.identifier) {
        identifierRef.current?.focus();
      } else if (nextErrors.password) {
        passwordRef.current?.focus();
      }
      return;
    }

    setFieldErrors({});
    setFormError(null);
    setIsPending(true);

    try {
      const isEmail = trimmedIdentifier.includes("@");
      const result = isEmail
        ? await signIn.email({ email: trimmedIdentifier, password })
        : await signIn.username({ username: trimmedIdentifier, password });

      if (result.error) {
        const message = result.error.message ?? "";
        if (/nonaktif|banned|forbidden/i.test(message)) {
          setFormError("Akun Anda berstatus nonaktif. Hubungi Admin untuk mengaktifkan kembali.");
        } else {
          setFormError(
            "Email/username atau password tidak cocok. Periksa kembali kredensial Anda dan coba lagi.",
          );
        }
        setIsPending(false);
        return;
      }

      clearCachedClientActor();
      await navigate({ to: "/dashboard" });
    } catch {
      setFormError("Tidak dapat terhubung ke server. Periksa koneksi Anda dan coba lagi.");
      setIsPending(false);
    }
  }

  return (
    <main className="relative grid min-h-dvh w-full overflow-x-clip bg-background lg:grid-cols-12">
      {/* Left Section — Focused Authentication Panel */}
      <section className="relative flex flex-col justify-between px-4 py-8 sm:px-8 md:px-12 lg:col-span-5 lg:bg-card lg:px-10 lg:py-10 xl:px-14">
        {/* Subtle Mobile/Tablet Top Ambient Cyan Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-48 bg-gradient-to-b from-[#E3FDFD]/90 via-[#CBF1F5]/30 to-transparent lg:hidden"
        />

        {/* Brand Identity Header */}
        <header className="relative z-10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#1F7A80] to-[#399FA5] text-white shadow-xs ring-1 ring-[#71C9CE]/40">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="leading-tight">
              <p className="text-base font-semibold tracking-tight text-foreground">GENSUS</p>
              <p className="text-[11px] font-medium text-muted-foreground">Attendance System</p>
            </div>
          </div>
          <span className="inline-flex items-center rounded-full border border-brand-mid/70 bg-brand-soft px-2.5 py-0.5 text-[11px] font-medium text-accent-foreground">
            Admin &amp; Panitia
          </span>
        </header>

        {/* Centered Auth Card / Form Container */}
        <div className="relative z-10 mx-auto my-8 w-full max-w-[420px] rounded-2xl border border-border bg-card/95 p-6 shadow-xs backdrop-blur-md sm:p-8 lg:my-0 lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none lg:backdrop-blur-none">
          <div className="mb-7 space-y-2">
            <p className="text-xs font-semibold uppercase tracking-widest text-brand-strong">
              Welcome Back
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-[28px]">
              Masuk ke GENSUS
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Masuk ke GENSUS Attendance System untuk mengelola kehadiran dengan lebih mudah dan
              terorganisir.
            </p>
          </div>

          {formError ? (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-status-danger-fg/25 bg-status-danger-bg px-3.5 py-3 text-sm text-status-danger-fg"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          ) : null}

          <form
            method="post"
            data-hydrated={hydrated ? "true" : "false"}
            onSubmit={handleSubmit}
            noValidate
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="login-identifier">Email atau Username</Label>
              <div className="relative">
                <User
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  ref={identifierRef}
                  id="login-identifier"
                  name="username"
                  type="text"
                  autoComplete="username"
                  spellCheck={false}
                  autoCapitalize="none"
                  placeholder="admin@gensus.local atau admin"
                  value={identifier}
                  onChange={(event) => {
                    setIdentifier(event.target.value);
                    if (fieldErrors.identifier) {
                      setFieldErrors((prev) => ({ ...prev, identifier: undefined }));
                    }
                  }}
                  aria-invalid={fieldErrors.identifier ? "true" : undefined}
                  aria-describedby={fieldErrors.identifier ? "login-identifier-error" : undefined}
                  className="h-11 rounded-lg bg-background/60 pl-10 focus-visible:bg-card"
                  required
                />
              </div>
              {fieldErrors.identifier ? (
                <p
                  id="login-identifier-error"
                  className="flex items-center gap-1.5 text-xs text-destructive"
                >
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{fieldErrors.identifier}</span>
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="login-password">Password</Label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  ref={passwordRef}
                  id="login-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Masukkan password"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    if (fieldErrors.password) {
                      setFieldErrors((prev) => ({ ...prev, password: undefined }));
                    }
                  }}
                  aria-invalid={fieldErrors.password ? "true" : undefined}
                  aria-describedby={fieldErrors.password ? "login-password-error" : undefined}
                  className="h-11 rounded-lg bg-background/60 pr-11 pl-10 focus-visible:bg-card"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {fieldErrors.password ? (
                <p
                  id="login-password-error"
                  className="flex items-center gap-1.5 text-xs text-destructive"
                >
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{fieldErrors.password}</span>
                </p>
              ) : null}
            </div>

            <Button
              type="submit"
              size="lg"
              aria-disabled={isPending ? "true" : undefined}
              className="mt-2 h-11 w-full rounded-lg bg-gradient-to-r from-[#1F7A80] to-[#2B8B91] text-white shadow-sm transition-all hover:from-[#186469] hover:to-[#22767B] hover:shadow"
            >
              {isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              <span>Masuk</span>
              {!isPending ? <ArrowRight className="h-4 w-4" aria-hidden="true" /> : null}
            </Button>
          </form>

          <div className="mt-6 rounded-xl border border-border/80 bg-brand-soft/50 px-3.5 py-3 text-xs leading-relaxed text-muted-foreground">
            Peserta pengajian tidak memerlukan akun login. Hubungi Admin jika Anda membutuhkan akses
            Panitia.
          </div>
        </div>

        {/* Subtle Footer Metadata */}
        <footer className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <span>GENSUS · Generus Siap Untuk Sabilillah</span>
          <span className="inline-flex items-center gap-1">
            <Lock className="h-3 w-3 text-brand-strong" aria-hidden="true" />
            <span>Akses terverifikasi server</span>
          </span>
        </footer>
      </section>

      {/* Right Section — Next-Gen Attendance Visual Branding Showcase */}
      <div className="hidden lg:col-span-7 lg:block">
        <LoginShowcase />
      </div>
    </main>
  );
}
