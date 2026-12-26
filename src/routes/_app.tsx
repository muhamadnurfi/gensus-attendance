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
  ChevronDown,
  ChevronsUpDown,
  ClipboardList,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ScrollText,
  ShieldCheck,
  TrendingUp,
  UserCheck,
  UserCog,
  Users,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { AppBreadcrumb } from "@/components/shared/app-breadcrumb";
import { getInitials } from "@/components/shared/eco-table";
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
      if (cached.mustChangePassword) {
        throw redirect({ to: "/change-password" });
      }
      return { actor: cached };
    }
    const actor = await getCurrentActorFn();
    if (!actor) {
      clearCachedClientActor();
      throw redirect({ to: "/login" });
    }
    setCachedClientActor(actor);
    if (actor.mustChangePassword) {
      throw redirect({ to: "/change-password" });
    }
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

  type NavItem = {
    to:
      | "/dashboard"
      | "/sessions"
      | "/history"
      | "/daily-report"
      | "/recap"
      | "/analytics"
      | "/participants"
      | "/participants/profile"
      | "/committees"
      | "/audit-logs";
    label: string;
    icon: typeof LayoutDashboard;
    visible: boolean;
    isActive?: (path: string) => boolean;
  };

  const navGroups: Array<{ id: string; label: string; items: NavItem[] }> = (
    [
      {
        id: "overview",
        label: "Overview",
        items: [
          {
            to: "/dashboard",
            label: "Dashboard",
            icon: LayoutDashboard,
            visible: true,
          },
        ],
      },
      {
        id: "attendance",
        label: "Attendance",
        items: [
          {
            to: "/sessions",
            label: "Sessions",
            icon: CalendarDays,
            visible: true,
          },
          {
            to: "/history",
            label: "Session History",
            icon: History,
            visible: true,
          },
          {
            to: "/daily-report",
            label: "Daily Report",
            icon: ClipboardList,
            visible: true,
          },
          {
            to: "/recap",
            label: "Monthly Recap",
            icon: BarChart3,
            visible: true,
          },
          {
            to: "/analytics",
            label: "Analytics",
            icon: TrendingUp,
            visible: true,
          },
        ],
      },
      {
        id: "directory",
        label: "Directory",
        items: [
          {
            to: "/participants",
            label: "Participants",
            icon: Users,
            visible: true,
            isActive: (path: string) => path === "/participants" || path === "/participants/",
          },
          {
            to: "/participants/profile",
            label: "Participant Profile",
            icon: UserCheck,
            visible: true,
            isActive: (path: string) =>
              path.startsWith("/participants/") && path !== "/participants/",
          },
        ],
      },
      {
        id: "administration",
        label: "Administration",
        items: [
          {
            to: "/committees",
            label: "Committee",
            icon: UserCog,
            visible: canManageCommittee,
          },
          {
            to: "/audit-logs",
            label: "Audit Log",
            icon: ScrollText,
            visible: canViewAuditLogs,
          },
        ],
      },
    ] satisfies Array<{ id: string; label: string; items: NavItem[] }>
  )
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => item.visible),
    }))
    .filter((group) => group.items.length > 0);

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
      {/* Desktop Sidebar (fixed full-height dark charcoal rail #191C21 — immune to body scroll-lock) */}
      <aside
        data-surface="dark"
        aria-label="Navigasi utama"
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden h-dvh shrink-0 flex-col border-e border-border bg-card transition-[width] duration-[250ms] ease-[var(--ease-smooth-out)] motion-reduce:transition-none lg:flex print:hidden",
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

        <nav
          className={cn(
            "flex-1 overflow-y-auto overscroll-contain p-3",
            sidebarCollapsed ? "space-y-2" : "space-y-4",
          )}
        >
          {navGroups.map((group, groupIndex) => {
            const headingId = `sidebar-group-${group.id}`;
            return (
              <section
                key={group.id}
                aria-labelledby={sidebarCollapsed ? undefined : headingId}
                aria-label={sidebarCollapsed ? group.label : undefined}
              >
                {sidebarCollapsed ? (
                  groupIndex > 0 ? (
                    <hr className="mx-auto mb-2 w-6 border-0 border-t border-border/80" />
                  ) : null
                ) : (
                  <p
                    id={headingId}
                    className="eco-mono-label px-3.5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/85"
                  >
                    {group.label}
                  </p>
                )}
                <div className="space-y-1">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = item.isActive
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
                </div>
              </section>
            );
          })}
        </nav>

        <div className="border-t border-border p-3">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Menu akun ${actor.fullName}`}
                title={sidebarCollapsed ? `${actor.fullName} (${actor.role})` : undefined}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-2xl border border-border bg-secondary/80 text-left transition-colors hover:border-brand-mid/70 hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:border-brand-mid data-[state=open]:bg-secondary",
                  sidebarCollapsed ? "h-11 justify-center p-0" : "px-3 py-2",
                )}
              >
                <span
                  aria-hidden="true"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-primary ring-1 ring-inset ring-brand-mid/70"
                >
                  {getInitials(actor.fullName)}
                </span>
                {!sidebarCollapsed ? (
                  <>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-foreground">
                        {actor.fullName}
                      </span>
                      <span className="eco-mono-label block truncate text-[11px] capitalize text-muted-foreground">
                        {actor.role}
                      </span>
                    </span>
                    <ChevronsUpDown
                      className="h-4 w-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                  </>
                ) : null}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              side={sidebarCollapsed ? "right" : "top"}
              align={sidebarCollapsed ? "end" : "start"}
              sideOffset={8}
              className="w-60"
            >
              <DropdownMenuLabel className="font-normal">
                <div className="flex items-center gap-2.5 py-0.5">
                  <span
                    aria-hidden="true"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-primary ring-1 ring-inset ring-brand-mid/80"
                  >
                    {getInitials(actor.fullName)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {actor.fullName}
                    </p>
                    <p className="eco-mono-label truncate text-[11px] text-muted-foreground">
                      {actor.email}
                    </p>
                  </div>
                </div>
                <div className="mt-2">
                  <Badge tone={actor.role === "admin" ? "info" : "neutral"} className="capitalize">
                    {actor.role}
                  </Badge>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                disabled={isLoggingOut}
                onSelect={() => void handleLogout()}
              >
                <LogOut aria-hidden="true" />
                <span>{isLoggingOut ? "Keluar…" : "Keluar"}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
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

            <nav className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-3">
              {navGroups.map((group) => {
                const headingId = `mobile-sidebar-group-${group.id}`;
                return (
                  <section key={group.id} aria-labelledby={headingId}>
                    <p
                      id={headingId}
                      className="eco-mono-label px-3.5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/85"
                    >
                      {group.label}
                    </p>
                    <div className="space-y-1">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        const active = item.isActive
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
                    </div>
                  </section>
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
      <div
        className={cn(
          "flex min-w-0 w-full max-w-full flex-1 flex-col pt-16 transition-[padding-left] duration-[250ms] ease-[var(--ease-smooth-out)] motion-reduce:transition-none lg:pt-0 print:pt-0 print:pl-0",
          sidebarCollapsed ? "lg:pl-[4.5rem]" : "lg:pl-64",
        )}
      >
        <header
          data-surface="dark"
          className="fixed inset-x-0 top-0 z-30 flex h-16 w-full max-w-full items-center justify-between gap-3 border-b border-border bg-card px-4 lg:hidden print:hidden"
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
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Menu akun ${actor.fullName}`}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-border bg-secondary/90 py-1 pr-2.5 pl-1.5 text-foreground transition-colors hover:border-brand-mid/70 hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span
                  aria-hidden="true"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[11px] font-semibold text-primary ring-1 ring-inset ring-brand-mid/70"
                >
                  {getInitials(actor.fullName)}
                </span>
                <span className="eco-mono-label text-[11px] font-medium capitalize text-foreground">
                  {actor.role}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={8} className="w-60">
              <DropdownMenuLabel className="font-normal">
                <p className="truncate text-sm font-semibold text-foreground">{actor.fullName}</p>
                <p className="eco-mono-label truncate text-[11px] text-muted-foreground">
                  {actor.email}
                </p>
                <div className="mt-2">
                  <Badge tone={actor.role === "admin" ? "info" : "neutral"} className="capitalize">
                    {actor.role}
                  </Badge>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                disabled={isLoggingOut}
                onSelect={() => void handleLogout()}
              >
                <LogOut aria-hidden="true" />
                <span>{isLoggingOut ? "Keluar…" : "Keluar"}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full min-w-0 max-w-6xl flex-1 overflow-x-clip px-4 py-6 focus:outline-none sm:px-6 lg:py-8"
        >
          <AppBreadcrumb className="mb-4" />
          <Outlet />
        </main>
      </div>
    </div>
  );
}
