import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { AlertCircle, Eye, EyeOff, Loader2, ShieldCheck } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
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
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
        <div className="mb-6 space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full bg-accent px-3 py-1 text-xs font-medium text-accent-foreground">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>GENSUS Attendance System</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Masuk ke GENSUS</h1>
          <p className="text-sm text-muted-foreground">
            Khusus Admin dan Panitia. Gunakan email atau username yang terdaftar.
          </p>
        </div>

        {formError ? (
          <div
            role="alert"
            className="mb-5 flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/5 px-3.5 py-3 text-sm text-destructive"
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
              required
            />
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
                className="pr-11"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
            className="mt-2 w-full"
          >
            {isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            <span>Masuk</span>
          </Button>
        </form>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Peserta pengajian tidak memerlukan akun login. Hubungi Admin jika Anda membutuhkan akses
          Panitia.
        </p>
      </div>
    </main>
  );
}
