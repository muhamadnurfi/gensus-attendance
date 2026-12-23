import {
  createFileRoute,
  Link,
  Outlet,
  redirect,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import {
  BarChart3,
  CalendarDays,
  ClipboardList,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ScrollText,
  ShieldCheck,
  UserCheck,
  UserCog,
  Users,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  clearCachedClientActor,
  getCachedClientActor,
  setCachedClientActor,
} from "@/lib/auth/actor-cache";
import { getCurrentActorFn } from "@/lib/auth/session.functions";
import { cn } from "@/lib/utils";
import { signOut } from "@/modules/auth-access/client";
import { hasPermission } from "@/modules/auth-access/permissions";

export const Route = createFileRoute("/_app")({
  beforeLoad: async () => {
    const cached = getCachedClientActor();
    if (cached) {
      return { actor: cached };
    }
    const actor = await getCurrentActorFn();
    if (!actor) {
      clearCachedClientActor();
      throw redirect({ to: "/login" });
    }
    setCachedClientActor(actor);
    return { actor };
  },
  component: AuthenticatedAppLayout,
});

function AuthenticatedAppLayout() {
  const { actor } = Route.useRouteContext();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const isNavigating = useRouterState({ select: (state) => state.isLoading });
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  useEffect(() => {
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileOpen]);

  const canManageCommittee = hasPermission(actor.role, "committee:read");
  const canViewAuditLogs = hasPermission(actor.role, "audit:read");

  const navItems = [
    {
      to: "/dashboard" as const,
      label: "Dashboard",
      icon: LayoutDashboard,
      visible: true,
    },
    {
      to: "/sessions" as const,
      label: "Sessions",
      icon: CalendarDays,
      visible: true,
    },
    {
      to: "/history" as const,
      label: "Session History",
      icon: History,
      visible: true,
    },
    {
      to: "/daily-report" as const,
      label: "Daily Report",
      icon: ClipboardList,
      visible: true,
    },
    {
      to: "/recap" as const,
      label: "Monthly Recap",
      icon: BarChart3,
      visible: true,
    },
    {
      to: "/participants" as const,
      label: "Participants",
      icon: Users,
      visible: true,
      isActive: (path: string) => path === "/participants" || path === "/participants/",
    },
    {
      to: "/participants/profile" as const,
      label: "Participant Profile",
      icon: UserCheck,
      visible: true,
      isActive: (path: string) => path.startsWith("/participants/") && path !== "/participants/",
    },
    {
      to: "/committees" as const,
      label: "Committee",
      icon: UserCog,
      visible: canManageCommittee,
    },
    {
      to: "/audit-logs" as const,
      label: "Audit Log",
      icon: ScrollText,
      visible: canViewAuditLogs,
    },
  ].filter((item) => item.visible);

  async function handleLogout() {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      clearCachedClientActor();
      await signOut();
      await navigate({ to: "/login" });
    } finally {
      setIsLoggingOut(false);
    }
  }

  return (
    <div
      data-hydrated={hydrated ? "true" : "false"}
      className="eco-shell-canvas relative flex min-h-dvh w-full max-w-full overflow-x-clip bg-background text-foreground"
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3.5 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:shadow-md focus:outline-none focus:ring-2 focus:ring-ring"
      >
        Lewati ke konten utama
      </a>
      {isNavigating ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-primary/15 print:hidden"
        >
          <div className="h-full w-1/3 animate-pulse rounded-full bg-primary" />
        </div>
      ) : null}
      {/* Desktop Sidebar (sticky full-height dark charcoal rail #191C21) */}
      <aside
        data-surface="dark"
        aria-label="Navigasi utama"
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 flex-col border-e border-border bg-card transition-[width] duration-[250ms] ease-[var(--ease-smooth-out)] motion-reduce:transition-none lg:flex print:hidden",
          sidebarCollapsed ? "w-[4.5rem]" : "w-64",
        )}
      >
        <div
          className={cn(
            "shrink-0 border-b border-border",
            sidebarCollapsed
              ? "flex flex-col items-center gap-2 px-2 py-3"
              : "flex h-16 items-center justify-between gap-2 px-4",
          )}
        >
          <Link
            to="/dashboard"
            aria-label={sidebarCollapsed ? "GENSUS Dashboard" : undefined}
            title={sidebarCollapsed ? "GENSUS" : undefined}
            className={cn(
              "flex min-w-0 items-center font-semibold tracking-tight text-foreground rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              sidebarCollapsed ? "h-9 w-9 justify-center hover:bg-brand-soft" : "gap-2.5",
            )}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-primary ring-1 ring-inset ring-brand-mid/70">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            {!sidebarCollapsed ? (
              <span className="eco-display truncate text-lg tracking-tight">GENSUS</span>
            ) : null}
          </Link>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((prev) => !prev)}
            aria-label={sidebarCollapsed ? "Perluas sidebar" : "Ciutkan sidebar"}
            title={sidebarCollapsed ? "Perluas sidebar" : "Ciutkan sidebar"}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              "isActive" in item && typeof item.isActive === "function"
                ? item.isActive(pathname)
                : pathname === item.to || pathname.startsWith(`${item.to}/`);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  "flex min-h-10 items-center gap-3 rounded-[31px] px-3.5 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "bg-cta font-semibold text-cta-foreground shadow-2xs"
                    : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                  sidebarCollapsed && "justify-center rounded-full px-0",
                )}
                aria-current={active ? "page" : undefined}
                title={sidebarCollapsed ? item.label : undefined}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {!sidebarCollapsed ? <span className="truncate">{item.label}</span> : null}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-border p-3">
          {!sidebarCollapsed ? (
            <div className="mb-3 rounded-2xl border border-border bg-secondary/80 px-3 py-2.5">
              <p className="truncate text-sm font-medium text-foreground">{actor.fullName}</p>
              <p className="eco-mono-label truncate text-[11px] capitalize text-muted-foreground">
                {actor.role} · {actor.email}
              </p>
            </div>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            aria-disabled={isLoggingOut ? "true" : undefined}
            onClick={handleLogout}
            className={cn("w-full", sidebarCollapsed && "px-0")}
            title={sidebarCollapsed ? "Keluar" : undefined}
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            {!sidebarCollapsed ? <span>Keluar</span> : null}
          </Button>
        </div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <button
            type="button"
            aria-label="Tutup menu navigasi"
            tabIndex={-1}
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 bg-black/65 backdrop-blur-[2px]"
          />
          <aside
            data-surface="dark"
            role="dialog"
            aria-modal="true"
            aria-label="Menu navigasi mobile"
            className="relative z-10 flex h-dvh w-72 max-w-[85vw] flex-col overscroll-contain border-e border-border bg-card shadow-xl"
          >
            <div className="flex h-16 items-center justify-between border-b border-border px-4">
              <div className="flex items-center gap-2 font-semibold text-foreground">
                <ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" />
                <span>GENSUS</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Tutup menu navigasi"
                className="flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <nav className="flex-1 space-y-1 overflow-y-auto p-3">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active =
                  "isActive" in item && typeof item.isActive === "function"
                    ? item.isActive(pathname)
                    : pathname === item.to || pathname.startsWith(`${item.to}/`);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      "flex min-h-11 items-center gap-3 rounded-[31px] px-3.5 py-2.5 text-sm transition-colors",
                      active
                        ? "bg-cta font-semibold text-cta-foreground shadow-2xs"
                        : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                    )}
                    aria-current={active ? "page" : undefined}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            <div className="border-t border-border p-4">
              <p className="truncate text-sm font-medium text-foreground">{actor.fullName}</p>
              <p className="truncate text-xs capitalize text-muted-foreground">
                {actor.role} · {actor.email}
              </p>
              <Button
                variant="outline"
                size="sm"
                aria-disabled={isLoggingOut ? "true" : undefined}
                onClick={handleLogout}
                className="mt-3 w-full"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Keluar</span>
              </Button>
            </div>
          </aside>
        </div>
      ) : null}

      {/* Main Content Shell */}
      <div className="flex min-w-0 w-full max-w-full flex-1 flex-col">
        <header
          data-surface="dark"
          className="sticky top-0 z-20 flex h-16 w-full max-w-full items-center justify-between gap-3 border-b border-border bg-card px-4 lg:hidden print:hidden"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Buka menu navigasi"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-border bg-card text-foreground hover:bg-muted"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="flex min-w-0 items-center gap-2">
              <ShieldCheck className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <span className="truncate font-semibold tracking-tight">GENSUS</span>
            </div>
          </div>
          <span className="eco-mono-label shrink-0 rounded-full border border-brand-mid/40 bg-brand-soft px-2.5 py-0.5 text-[11px] font-medium capitalize text-primary">
            {actor.role}
          </span>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full min-w-0 max-w-6xl flex-1 overflow-x-clip px-4 py-6 focus:outline-none sm:px-6 lg:py-8"
        >
          <Outlet />
        </main>
      </div>
    </div>
  );
}
