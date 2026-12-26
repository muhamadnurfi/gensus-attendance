import { Link, useMatches, useRouterState } from "@tanstack/react-router";
import { Fragment } from "react";
import {
  Breadcrumb,
  BreadcrumbEllipsis,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export type BreadcrumbRouteTarget =
  | "/dashboard"
  | "/sessions"
  | "/history"
  | "/daily-report"
  | "/recap"
  | "/analytics"
  | "/participants"
  | "/committees"
  | "/audit-logs";

export interface BreadcrumbSegment {
  label: string;
  to?: BreadcrumbRouteTarget;
}

export interface BreadcrumbDynamicContext {
  participantFullName?: string;
}

const STATIC_ROUTE_LABELS: Record<string, string> = {
  "/sessions": "Sessions",
  "/history": "Session History",
  "/daily-report": "Daily Report",
  "/recap": "Monthly Recap",
  "/analytics": "Analytics",
  "/participants": "Participants",
  "/committees": "Committee",
  "/audit-logs": "Audit Log",
};

function normalizePath(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith("/")) {
    return pathname.slice(0, -1);
  }
  return pathname;
}

/**
 * Resolves the active authenticated route into a clean, non-redundant breadcrumb trail.
 * Returns an empty array for non-app routes (e.g. /login) so auth pages never show breadcrumbs.
 */
export function resolveBreadcrumbSegments(
  rawPathname: string,
  context: BreadcrumbDynamicContext = {},
): BreadcrumbSegment[] {
  const pathname = normalizePath(rawPathname);

  if (
    pathname === "/login" ||
    pathname === "/change-password" ||
    pathname === "/" ||
    pathname.startsWith("/api/")
  ) {
    return [];
  }

  if (pathname === "/dashboard") {
    return [{ label: "Dashboard" }];
  }

  const staticLabel = STATIC_ROUTE_LABELS[pathname];
  if (staticLabel) {
    return [{ label: "Dashboard", to: "/dashboard" }, { label: staticLabel }];
  }

  if (pathname.startsWith("/sessions/")) {
    return [
      { label: "Dashboard", to: "/dashboard" },
      { label: "Sessions", to: "/sessions" },
      { label: "Session Detail" },
    ];
  }

  if (pathname === "/participants/profile") {
    return [
      { label: "Dashboard", to: "/dashboard" },
      { label: "Participants", to: "/participants" },
      { label: "Participant Profile" },
    ];
  }

  if (pathname.startsWith("/participants/")) {
    const leafLabel = context.participantFullName?.trim() || "Participant Profile";
    return [
      { label: "Dashboard", to: "/dashboard" },
      { label: "Participants", to: "/participants" },
      { label: leafLabel },
    ];
  }

  return [];
}

function extractParticipantName(
  matches: ReadonlyArray<{ loaderData?: unknown }>,
): string | undefined {
  for (let i = matches.length - 1; i >= 0; i -= 1) {
    const data = matches[i]?.loaderData;
    if (data && typeof data === "object" && "detail" in data) {
      const detail = (data as { detail?: unknown }).detail;
      if (detail && typeof detail === "object" && "participant" in detail) {
        const participant = (detail as { participant?: unknown }).participant;
        if (
          participant &&
          typeof participant === "object" &&
          "fullName" in participant &&
          typeof (participant as { fullName?: unknown }).fullName === "string"
        ) {
          return (participant as { fullName: string }).fullName;
        }
      }
    }
  }
  return undefined;
}

export function AppBreadcrumb({ className }: { className?: string }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const matches = useMatches();

  const participantFullName = extractParticipantName(matches);
  const segments = resolveBreadcrumbSegments(pathname, { participantFullName });

  if (segments.length === 0) {
    return null;
  }

  const collapsibleMiddle = segments.length >= 4 ? segments.slice(1, -1) : [];
  const lastSegment = segments[segments.length - 1];

  return (
    <Breadcrumb className={cn("min-w-0 max-w-full print:hidden", className)}>
      <BreadcrumbList className="flex-nowrap overflow-hidden">
        {segments.length >= 4 && lastSegment ? (
          <>
            {/* Root */}
            <BreadcrumbItem className="shrink-0">
              {segments[0]?.to ? (
                <BreadcrumbLink asChild className="-ml-2">
                  <Link to={segments[0].to}>{segments[0].label}</Link>
                </BreadcrumbLink>
              ) : (
                <BreadcrumbPage className="pl-0">{segments[0]?.label}</BreadcrumbPage>
              )}
            </BreadcrumbItem>

            <BreadcrumbSeparator />

            {/* Collapsed middle items on mobile via shadcn DropdownMenu */}
            <BreadcrumbItem className="shrink-0 sm:hidden">
              <DropdownMenu>
                <DropdownMenuTrigger
                  type="button"
                  aria-label="Tampilkan parent halaman"
                  className="inline-flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-card/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <BreadcrumbEllipsis />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  {collapsibleMiddle.map((mid) =>
                    mid.to ? (
                      <DropdownMenuItem key={mid.label} asChild>
                        <Link to={mid.to}>{mid.label}</Link>
                      </DropdownMenuItem>
                    ) : (
                      <DropdownMenuItem key={mid.label} disabled>
                        {mid.label}
                      </DropdownMenuItem>
                    ),
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </BreadcrumbItem>
            <BreadcrumbSeparator className="sm:hidden" />

            {/* Expanded middle items on >= sm */}
            {collapsibleMiddle.map((mid) => (
              <Fragment key={mid.label}>
                <BreadcrumbItem className="hidden shrink-0 sm:inline-flex">
                  {mid.to ? (
                    <BreadcrumbLink asChild>
                      <Link to={mid.to}>{mid.label}</Link>
                    </BreadcrumbLink>
                  ) : (
                    <BreadcrumbPage>{mid.label}</BreadcrumbPage>
                  )}
                </BreadcrumbItem>
                <BreadcrumbSeparator className="hidden sm:inline-flex" />
              </Fragment>
            ))}

            {/* Current leaf */}
            <BreadcrumbItem className="min-w-0">
              <BreadcrumbPage className="block max-w-[10rem] truncate sm:max-w-[18rem] md:max-w-sm">
                {lastSegment.label}
              </BreadcrumbPage>
            </BreadcrumbItem>
          </>
        ) : (
          segments.map((segment, index) => {
            const isFirst = index === 0;
            const isLast = index === segments.length - 1;
            const segmentKey = `${segment.to ?? "current"}:${segment.label}`;

            return (
              <Fragment key={segmentKey}>
                {index > 0 ? <BreadcrumbSeparator /> : null}
                <BreadcrumbItem className={isLast ? "min-w-0" : "shrink-0"}>
                  {isLast || !segment.to ? (
                    <BreadcrumbPage
                      className={cn(
                        "block truncate",
                        isLast && "max-w-[10rem] sm:max-w-[18rem] md:max-w-sm",
                        isFirst && "pl-0",
                      )}
                    >
                      {segment.label}
                    </BreadcrumbPage>
                  ) : (
                    <BreadcrumbLink asChild className={cn(isFirst && "-ml-2")}>
                      <Link to={segment.to}>{segment.label}</Link>
                    </BreadcrumbLink>
                  )}
                </BreadcrumbItem>
              </Fragment>
            );
          })
        )}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
