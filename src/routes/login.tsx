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
import { clearCachedClientActor, setCachedClientActor } from "@/lib/auth/actor-cache";
import { getCurrentActorFn } from "@/lib/auth/session.functions";
import { signIn } from "@/modules/auth-access/client";

export const Route = createFileRoute("/login")({
  beforeLoad: async () => {
    const actor = await getCurrentActorFn();
    if (actor) {
      throw redirect({ to: actor.mustChangePassword ? "/change-password" : "/dashboard" });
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
      const actor = await getCurrentActorFn();
      if (actor) {
        setCachedClientActor(actor);
      }
      await navigate({ to: actor?.mustChangePassword ? "/change-password" : "/dashboard" });
    } catch {
      setFormError("Tidak dapat terhubung ke server. Periksa koneksi Anda dan coba lagi.");
      setIsPending(false);
    }
  }

  return (
    <main className="eco-shell-canvas relative grid min-h-dvh w-full max-w-full grid-cols-1 overflow-x-clip bg-background lg:grid-cols-12">
      {/* Left Section — Focused Authentication Panel */}
      <section className="relative flex min-w-0 max-w-full flex-col justify-between px-4 py-8 sm:px-8 md:px-12 lg:col-span-5 lg:bg-card lg:px-10 lg:py-10 xl:px-14">
        {/* Brand Identity Header */}
        <header className="relative z-10 flex items-center justify-between gap-3">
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
          <span className="eco-mono-label inline-flex items-center rounded-full border border-brand-mid bg-brand-soft px-3 py-0.5 text-[11px] font-medium text-accent-foreground">
            Admin &amp; Panitia
          </span>
        </header>

        {/* Centered Auth Card / Form Container */}
        <div className="eco-surface relative z-10 mx-auto my-8 w-full max-w-[420px] rounded-xl border border-border bg-card p-6 sm:p-8 lg:my-0 lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none">
          <div className="mb-7 space-y-2">
            <p className="eco-mono-label text-xs font-semibold uppercase tracking-widest text-brand-strong">
              Welcome Back
            </p>
            <h1 className="eco-display text-2xl tracking-tight text-foreground sm:text-3xl">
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
                  placeholder="Masukkan email atau username Anda"
                  value={identifier}
                  onChange={(event) => {
                    setIdentifier(event.target.value);
                    if (fieldErrors.identifier) {
                      setFieldErrors((prev) => ({ ...prev, identifier: undefined }));
                    }
                  }}
                  aria-invalid={fieldErrors.identifier ? "true" : undefined}
                  aria-describedby={fieldErrors.identifier ? "login-identifier-error" : undefined}
                  className="h-11 rounded-lg pl-10"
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
                  className="h-11 rounded-lg pr-11 pl-10"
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
              className="mt-2 h-11 w-full"
            >
              {isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              <span>Login</span>
              {!isPending ? <ArrowRight className="h-4 w-4" aria-hidden="true" /> : null}
            </Button>
          </form>

          <div className="mt-6 rounded-2xl border border-border bg-secondary px-4 py-3 text-xs leading-relaxed text-muted-foreground">
            Peserta GENSUS tidak memerlukan akun login. Hubungi Admin jika Anda membutuhkan akses
            Panitia.
          </div>
        </div>

        {/* Subtle Footer Metadata */}
        <footer className="relative z-10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <span>GENSUS · Generus Siap Untuk Sabilillah</span>
          <span className="eco-mono-label inline-flex items-center gap-1">
            <Lock className="h-3 w-3 text-brand-strong" aria-hidden="true" />
            <span>Akses terverifikasi server</span>
          </span>
        </footer>
      </section>

      {/* Right Section — GENSUS Attendance Visual Branding Showcase */}
      <div className="hidden lg:col-span-7 lg:block">
        <LoginShowcase />
      </div>
    </main>
  );
}
