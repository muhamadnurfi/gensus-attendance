import { createFileRoute, Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  Award,
  BarChart3,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  HelpCircle,
  History,
  Loader2,
  LogOut,
  Minus,
  Printer,
  RotateCcw,
  Search,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { MonthlyTrendChart } from "@/components/analytics/monthly-trend-chart";
import { VillageComparisonChart } from "@/components/analytics/village-comparison-chart";
import { EcoAvatarChip, EcoCardHeader, EcoTableCard } from "@/components/shared/eco-table";
import { FeedbackBanner } from "@/components/shared/feedback-banner";
import { PageHeader } from "@/components/shared/page-header";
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
import {
  SELECT_ALL_VALUE,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ParticipantStatus } from "@/lib/db/schema";
import {
  buildAnalyticsFilterSummary,
  exportAnalyticsCsv,
  exportAnalyticsExcel,
  exportAnalyticsPdf,
} from "@/lib/export/analytics-export";
import { formatDateDdMmYyyy } from "@/lib/format-date";
import { getAttendanceAnalyticsFn } from "@/lib/server/reports.functions";
import { hasPermission } from "@/modules/auth-access/permissions";
import { formatBatchLabel } from "@/modules/participants/types";
import {
  calculateAttendanceRate,
  formatAttendanceRate,
  formatRateDelta,
  UNCLASSIFIED_FILTER_VALUE,
  UNCLASSIFIED_LABEL,
} from "@/modules/reports/metrics";
import type {
  AnalyticsDatePreset,
  AnalyticsParticipantStat,
  AnalyticsResult,
} from "@/modules/reports/types";

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const PARTICIPANT_PAGE_SIZE = 15;

const PRESET_OPTIONS: ReadonlyArray<{ id: Exclude<AnalyticsDatePreset, "custom">; label: string }> =
  [
    { id: "all", label: "Semua Periode" },
    { id: "this_month", label: "Bulan Ini" },
    { id: "last_3_months", label: "3 Bulan Terakhir" },
    { id: "last_6_months", label: "6 Bulan Terakhir" },
    { id: "this_year", label: "Tahun Ini" },
  ];

type ParticipantSortKey = "rate_desc" | "rate_asc" | "absent_desc" | "name_asc";

interface AnalyticsSearch {
  preset?: AnalyticsDatePreset;
  dateFrom?: string;
  dateTo?: string;
  village?: string;
  batch?: number;
  participantStatus?: ParticipantStatus;
}

interface FilterState {
  dateFrom: string;
  dateTo: string;
  village: string;
  batch: string;
  participantStatus: "" | ParticipantStatus;
}

function getJakartaYearMonth(): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    timeZone: "Asia/Jakarta",
  }).formatToParts(new Date());

  return {
    year: Number.parseInt(parts.find((p) => p.type === "year")?.value ?? "2026", 10),
    month: Number.parseInt(parts.find((p) => p.type === "month")?.value ?? "12", 10),
  };
}

function formatMonthBounds(year: number, month: number): { start: string; end: string } {
  const mm = String(month).padStart(2, "0");
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const dd = String(lastDay).padStart(2, "0");
  return {
    start: `${year}-${mm}-01`,
    end: `${year}-${mm}-${dd}`,
  };
}

function resolvePresetRange(preset: Exclude<AnalyticsDatePreset, "custom">): {
  dateFrom?: string;
  dateTo?: string;
} {
  if (preset === "all") {
    return { dateFrom: undefined, dateTo: undefined };
  }

  const { year, month } = getJakartaYearMonth();
  const currentBounds = formatMonthBounds(year, month);

  if (preset === "this_month") {
    return { dateFrom: currentBounds.start, dateTo: currentBounds.end };
  }

  if (preset === "this_year") {
    return { dateFrom: `${year}-01-01`, dateTo: `${year}-12-31` };
  }

  const monthsBack = preset === "last_3_months" ? 2 : 5;
  const startDate = new Date(Date.UTC(year, month - 1 - monthsBack, 1));
  const startBounds = formatMonthBounds(startDate.getUTCFullYear(), startDate.getUTCMonth() + 1);
  return { dateFrom: startBounds.start, dateTo: currentBounds.end };
}

function makeQueryCacheKey(state: FilterState): string {
  return [
    state.dateFrom || "start",
    state.dateTo || "end",
    state.village || "all_villages",
    state.batch || "all_batches",
    state.participantStatus || "all_status",
  ].join("::");
}

function formatShareText(part: number, total: number): string {
  if (total <= 0) return "0%";
  const pct = calculateAttendanceRate(part, total);
  return formatAttendanceRate(pct);
}

function getRateBadgeTone(rate: number | null): "positive" | "warning" | "danger" | "neutral" {
  if (rate === null) return "neutral";
  if (rate >= 80) return "positive";
  if (rate >= 50) return "warning";
  return "danger";
}

function sortParticipantRows(
  rows: ReadonlyArray<AnalyticsParticipantStat>,
  sortKey: ParticipantSortKey,
): AnalyticsParticipantStat[] {
  const copy = [...rows];
  if (sortKey === "rate_desc") {
    return copy; // Already canonically sorted by rate DESC in backend aggregator
  }
  if (sortKey === "rate_asc") {
    return copy.sort((a, b) => {
      if (a.attendanceRate === null && b.attendanceRate !== null) return 1;
      if (b.attendanceRate === null && a.attendanceRate !== null) return -1;
      if (
        a.attendanceRate !== null &&
        b.attendanceRate !== null &&
        a.attendanceRate !== b.attendanceRate
      ) {
        return a.attendanceRate - b.attendanceRate;
      }
      if (b.absent !== a.absent) return b.absent - a.absent;
      return a.fullName.localeCompare(b.fullName, "id");
    });
  }
  if (sortKey === "absent_desc") {
    return copy.sort((a, b) => {
      if (b.absent !== a.absent) return b.absent - a.absent;
      if (
        a.attendanceRate !== null &&
        b.attendanceRate !== null &&
        a.attendanceRate !== b.attendanceRate
      ) {
        return a.attendanceRate - b.attendanceRate;
      }
      return a.fullName.localeCompare(b.fullName, "id");
    });
  }
  return copy.sort(
    (a, b) =>
      a.fullName.localeCompare(b.fullName, "id") ||
      a.participantId.localeCompare(b.participantId, "id"),
  );
}

export const Route = createFileRoute("/_app/analytics")({
  validateSearch: (raw: Record<string, unknown>): AnalyticsSearch => {
    const validPresets = new Set<AnalyticsDatePreset>([
      "all",
      "this_month",
      "last_3_months",
      "last_6_months",
      "this_year",
      "custom",
    ]);
    const preset =
      typeof raw.preset === "string" && validPresets.has(raw.preset as AnalyticsDatePreset)
        ? (raw.preset as AnalyticsDatePreset)
        : undefined;
    const dateFrom =
      typeof raw.dateFrom === "string" && ISO_DATE_PATTERN.test(raw.dateFrom)
        ? raw.dateFrom
        : undefined;
    const dateTo =
      typeof raw.dateTo === "string" && ISO_DATE_PATTERN.test(raw.dateTo) ? raw.dateTo : undefined;
    const village =
      typeof raw.village === "string" && raw.village.trim().length > 0
        ? raw.village.trim()
        : undefined;
    const parsedBatch =
      typeof raw.batch === "number"
        ? raw.batch
        : typeof raw.batch === "string" && /^\d+$/.test(raw.batch)
          ? Number.parseInt(raw.batch, 10)
          : undefined;
    const batch =
      parsedBatch !== undefined && Number.isInteger(parsedBatch) && parsedBatch >= 1
        ? parsedBatch
        : undefined;
    const participantStatus =
      raw.participantStatus === "active" || raw.participantStatus === "inactive"
        ? raw.participantStatus
        : undefined;

    return { preset, dateFrom, dateTo, village, batch, participantStatus };
  },
  loaderDeps: ({ search }) => ({
    preset: search.preset,
    dateFrom: search.dateFrom,
    dateTo: search.dateTo,
    village: search.village,
    batch: search.batch,
    participantStatus: search.participantStatus,
  }),
  loader: async ({ deps }) => {
    const commonFilters = {
      village: deps.village,
      batch: deps.batch,
      participantStatus: deps.participantStatus,
    };
    if (deps.dateFrom || deps.dateTo) {
      return getAttendanceAnalyticsFn({
        data: {
          dateFrom: deps.dateFrom,
          dateTo: deps.dateTo,
          ...commonFilters,
        },
      });
    }
    if (deps.preset && deps.preset !== "custom" && deps.preset !== "all") {
      const bounds = resolvePresetRange(deps.preset);
      return getAttendanceAnalyticsFn({
        data: {
          ...bounds,
          ...commonFilters,
        },
      });
    }
    return getAttendanceAnalyticsFn({ data: commonFilters });
  },
  component: AttendanceAnalyticsPage,
});

function AttendanceAnalyticsPage() {
  const initialData = Route.useLoaderData();
  const searchParams = Route.useSearch();
  const { actor } = Route.useRouteContext();
  const canExport = hasPermission(actor.role, "report:export");

  const initialFilterState: FilterState = {
    dateFrom: initialData.appliedRange.dateFrom ?? "",
    dateTo: initialData.appliedRange.dateTo ?? "",
    village: initialData.appliedFilters.village ?? "",
    batch:
      initialData.appliedFilters.batch !== null ? String(initialData.appliedFilters.batch) : "",
    participantStatus: initialData.appliedFilters.participantStatus ?? "",
  };

  const [analytics, setAnalytics] = useState<AnalyticsResult>(initialData);
  const [activePreset, setActivePreset] = useState<AnalyticsDatePreset>(
    searchParams.preset ??
      (initialData.appliedRange.dateFrom || initialData.appliedRange.dateTo ? "custom" : "all"),
  );
  const [dateFrom, setDateFrom] = useState(initialFilterState.dateFrom);
  const [dateTo, setDateTo] = useState(initialFilterState.dateTo);
  const [villageFilter, setVillageFilter] = useState(initialFilterState.village);
  const [batchFilter, setBatchFilter] = useState(initialFilterState.batch);
  const [statusFilter, setStatusFilter] = useState<"" | ParticipantStatus>(
    initialFilterState.participantStatus,
  );
  const [isLoading, setIsLoading] = useState(false);
  const [exporting, setExporting] = useState<"excel" | "pdf" | "csv" | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Client-side table controls for Full Participant Analytics (0 extra DB queries)
  const [participantSearch, setParticipantSearch] = useState("");
  const [participantSort, setParticipantSort] = useState<ParticipantSortKey>("rate_desc");
  const [participantPage, setParticipantPage] = useState(1);

  const requestSeqRef = useRef(0);
  const cacheRef = useRef<Map<string, AnalyticsResult>>(
    new Map([[makeQueryCacheKey(initialFilterState), initialData]]),
  );

  useEffect(() => {
    const synced: FilterState = {
      dateFrom: initialData.appliedRange.dateFrom ?? "",
      dateTo: initialData.appliedRange.dateTo ?? "",
      village: initialData.appliedFilters.village ?? "",
      batch:
        initialData.appliedFilters.batch !== null ? String(initialData.appliedFilters.batch) : "",
      participantStatus: initialData.appliedFilters.participantStatus ?? "",
    };
    cacheRef.current.set(makeQueryCacheKey(synced), initialData);
    setAnalytics(initialData);
    setDateFrom(synced.dateFrom);
    setDateTo(synced.dateTo);
    setVillageFilter(synced.village);
    setBatchFilter(synced.batch);
    setStatusFilter(synced.participantStatus);
    setActivePreset(
      searchParams.preset ??
        (initialData.appliedRange.dateFrom || initialData.appliedRange.dateTo ? "custom" : "all"),
    );
    setParticipantPage(1);
    setErrorMessage(null);
  }, [initialData, searchParams.preset]);

  async function applyFilters(next: FilterState, nextPreset: AnalyticsDatePreset) {
    setActivePreset(nextPreset);
    setDateFrom(next.dateFrom);
    setDateTo(next.dateTo);
    setVillageFilter(next.village);
    setBatchFilter(next.batch);
    setStatusFilter(next.participantStatus);
    setParticipantPage(1);

    if (next.dateFrom && next.dateTo && next.dateFrom > next.dateTo) {
      setErrorMessage("Tanggal mulai tidak boleh melebihi tanggal akhir.");
      return;
    }

    setErrorMessage(null);
    const key = makeQueryCacheKey(next);
    const cached = cacheRef.current.get(key);
    if (cached) {
      setAnalytics(cached);
      return;
    }

    const requestId = requestSeqRef.current + 1;
    requestSeqRef.current = requestId;
    setIsLoading(true);
    try {
      const fresh = await getAttendanceAnalyticsFn({
        data: {
          dateFrom: next.dateFrom || undefined,
          dateTo: next.dateTo || undefined,
          village: next.village || undefined,
          batch: next.batch ? Number.parseInt(next.batch, 10) : undefined,
          participantStatus: next.participantStatus || undefined,
        },
      });
      if (requestSeqRef.current !== requestId) return;
      cacheRef.current.set(key, fresh);
      setAnalytics(fresh);
    } catch (err) {
      if (requestSeqRef.current !== requestId) return;
      setErrorMessage(
        err instanceof Error && err.message
          ? err.message
          : "Gagal memuat data Analytics. Silakan coba lagi.",
      );
    } finally {
      if (requestSeqRef.current === requestId) {
        setIsLoading(false);
      }
    }
  }

  function handleSelectPreset(preset: Exclude<AnalyticsDatePreset, "custom">) {
    const range = resolvePresetRange(preset);
    void applyFilters(
      {
        dateFrom: range.dateFrom ?? "",
        dateTo: range.dateTo ?? "",
        village: villageFilter,
        batch: batchFilter,
        participantStatus: statusFilter,
      },
      preset,
    );
  }

  function handleDateChange(nextDateFrom: string, nextDateTo: string) {
    void applyFilters(
      {
        dateFrom: nextDateFrom,
        dateTo: nextDateTo,
        village: villageFilter,
        batch: batchFilter,
        participantStatus: statusFilter,
      },
      "custom",
    );
  }

  function handleVillageChange(nextVillage: string) {
    void applyFilters(
      {
        dateFrom,
        dateTo,
        village: nextVillage,
        batch: batchFilter,
        participantStatus: statusFilter,
      },
      activePreset,
    );
  }

  function handleBatchChange(nextBatch: string) {
    void applyFilters(
      {
        dateFrom,
        dateTo,
        village: villageFilter,
        batch: nextBatch,
        participantStatus: statusFilter,
      },
      activePreset,
    );
  }

  function handleStatusChange(nextStatus: "" | ParticipantStatus) {
    void applyFilters(
      {
        dateFrom,
        dateTo,
        village: villageFilter,
        batch: batchFilter,
        participantStatus: nextStatus,
      },
      activePreset,
    );
  }

  function handleReset() {
    setParticipantSearch("");
    setParticipantSort("rate_desc");
    void applyFilters(
      {
        dateFrom: "",
        dateTo: "",
        village: "",
        batch: "",
        participantStatus: "",
      },
      "all",
    );
  }

  async function handleExport(kind: "excel" | "pdf" | "csv") {
    if (!canExport || exporting !== null || isLoading) return;
    setExporting(kind);
    try {
      if (kind === "csv") {
        exportAnalyticsCsv(analytics);
      } else if (kind === "excel") {
        await exportAnalyticsExcel(analytics);
      } else {
        await exportAnalyticsPdf(analytics);
      }
    } catch {
      setErrorMessage("Gagal membuat file export Analytics. Silakan coba lagi.");
    } finally {
      setExporting(null);
    }
  }

  const {
    summary,
    periodComparison,
    monthlyTrends,
    villageStats,
    participantStats,
    appliedRange,
    availableDateBounds,
    filterOptions,
  } = analytics;

  const hasAnyFilter = Boolean(dateFrom || dateTo || villageFilter || batchFilter || statusFilter);
  const totalRecords = summary.totalRecords;
  const presentShare = totalRecords > 0 ? (summary.present / totalRecords) * 100 : 0;
  const excusedShare = totalRecords > 0 ? (summary.excused / totalRecords) * 100 : 0;
  const sickShare = totalRecords > 0 ? (summary.sick / totalRecords) * 100 : 0;
  const absentShare = totalRecords > 0 ? (summary.absent / totalRecords) * 100 : 0;

  const filteredParticipants = useMemo(() => {
    const q = participantSearch.trim().toLowerCase();
    const searched = q
      ? participantStats.all.filter(
          (p) =>
            p.fullName.toLowerCase().includes(q) ||
            p.participantId.toLowerCase().includes(q) ||
            p.village.toLowerCase().includes(q),
        )
      : participantStats.all;
    return sortParticipantRows(searched, participantSort);
  }, [participantStats.all, participantSearch, participantSort]);

  const totalParticipantPages = Math.max(
    1,
    Math.ceil(filteredParticipants.length / PARTICIPANT_PAGE_SIZE),
  );
  const safeParticipantPage = Math.min(participantPage, totalParticipantPages);
  const visibleParticipants = useMemo(() => {
    const start = (safeParticipantPage - 1) * PARTICIPANT_PAGE_SIZE;
    return filteredParticipants.slice(start, start + PARTICIPANT_PAGE_SIZE);
  }, [filteredParticipants, safeParticipantPage]);

  const activeVillageLabel =
    villageFilter === UNCLASSIFIED_FILTER_VALUE ? UNCLASSIFIED_LABEL : villageFilter;

  return (
    <div className="min-w-0 space-y-5 overflow-x-clip sm:space-y-6">
      <div className="eco-reveal">
        <PageHeader
          eyebrow="Attendance Analytics"
          title="Analisis Kehadiran GENSUS"
          description="Ringkasan statistik kehadiran, perbandingan antarperiode, analisis per Desa (Village), serta performa peserta berdasarkan Session berstatus Selesai."
          actions={
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              {canExport ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" disabled={isLoading || exporting !== null}>
                      {exporting !== null ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Download className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>{exporting !== null ? "Mengekspor…" : "Export"}</span>
                      <ChevronDown
                        className="h-3.5 w-3.5 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    <DropdownMenuLabel>Export Attendance Analytics</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      disabled={isLoading || exporting !== null}
                      onSelect={() => void handleExport("excel")}
                    >
                      <FileSpreadsheet aria-hidden="true" />
                      <span>Export Excel (.xlsx)</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={isLoading || exporting !== null}
                      onSelect={() => void handleExport("pdf")}
                    >
                      <FileText aria-hidden="true" />
                      <span>Export PDF (.pdf)</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={isLoading || exporting !== null}
                      onSelect={() => void handleExport("csv")}
                    >
                      <Download aria-hidden="true" />
                      <span>Export CSV (.csv)</span>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem disabled={isLoading} onSelect={() => window.print()}>
                      <Printer aria-hidden="true" />
                      <span>Print / Cetak</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
              <Link to="/recap">
                <Button variant="outline" size="sm">
                  <BarChart3 className="h-4 w-4" aria-hidden="true" />
                  <span>Monthly Recap</span>
                </Button>
              </Link>
              <Link to="/history">
                <Button variant="outline" size="sm">
                  <History className="h-4 w-4" aria-hidden="true" />
                  <span>Session History</span>
                </Button>
              </Link>
            </div>
          }
        />
      </div>

      {/* Print-only active filter metadata summary */}
      <div className="hidden rounded-lg border border-border px-4 py-2.5 text-xs text-foreground print:block">
        <p className="font-semibold">Ringkasan Filter Aktif</p>
        <p className="mt-0.5 text-muted-foreground">
          {buildAnalyticsFilterSummary(analytics)} · Hanya Session berstatus Selesai
        </p>
      </div>

      {/* Period & Segment Filter Card */}
      <section
        aria-label="Filter analitik kehadiran"
        className="eco-surface eco-reveal eco-reveal-delay-1 space-y-4 rounded-xl border border-border bg-card p-4 sm:p-5 print:hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {PRESET_OPTIONS.map((preset) => {
              const isSelected = activePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleSelectPreset(preset.id)}
                  aria-pressed={isSelected}
                  className={
                    isSelected
                      ? "eco-mono-label min-h-9 rounded-full bg-cta px-3.5 py-1.5 text-xs font-semibold text-cta-foreground shadow-2xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      : "eco-mono-label min-h-9 rounded-full border border-border bg-secondary px-3.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  }
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          {isLoading ? (
            <span className="eco-mono-label inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
              <span>Memuat analitik…</span>
            </span>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-border/60 pt-3.5 sm:grid-cols-2 lg:grid-cols-12 lg:items-end">
          <div className="min-w-0 space-y-1.5 lg:col-span-3">
            <Label
              htmlFor="analytics-date-from"
              className="block text-xs font-medium text-muted-foreground"
            >
              Tanggal Mulai
            </Label>
            <Input
              id="analytics-date-from"
              type="date"
              value={dateFrom}
              disabled={isLoading}
              onChange={(event) => handleDateChange(event.target.value, dateTo)}
              className="w-full min-w-0"
            />
          </div>

          <div className="min-w-0 space-y-1.5 lg:col-span-3">
            <Label
              htmlFor="analytics-date-to"
              className="block text-xs font-medium text-muted-foreground"
            >
              Tanggal Akhir
            </Label>
            <Input
              id="analytics-date-to"
              type="date"
              value={dateTo}
              disabled={isLoading}
              onChange={(event) => handleDateChange(dateFrom, event.target.value)}
              className="w-full min-w-0"
            />
          </div>

          <div className="min-w-0 space-y-1.5 lg:col-span-2">
            <Label
              htmlFor="analytics-village-filter"
              className="block text-xs font-medium text-muted-foreground"
            >
              Desa (Village)
            </Label>
            <Select
              value={villageFilter || SELECT_ALL_VALUE}
              disabled={isLoading}
              onValueChange={(value) =>
                handleVillageChange(value === SELECT_ALL_VALUE ? "" : value)
              }
            >
              <SelectTrigger id="analytics-village-filter" aria-label="Filter Desa (Village)">
                <SelectValue placeholder="Semua Desa" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SELECT_ALL_VALUE}>Semua Desa</SelectItem>
                {filterOptions.villages.map((village) => (
                  <SelectItem key={village} value={village}>
                    {village}
                  </SelectItem>
                ))}
                {filterOptions.hasUnclassifiedVillage ? (
                  <SelectItem value={UNCLASSIFIED_FILTER_VALUE}>{UNCLASSIFIED_LABEL}</SelectItem>
                ) : null}
              </SelectContent>
            </Select>
          </div>

          <div className="min-w-0 space-y-1.5 lg:col-span-2">
            <Label
              htmlFor="analytics-batch-filter"
              className="block text-xs font-medium text-muted-foreground"
            >
              Batch
            </Label>
            <Select
              value={batchFilter || SELECT_ALL_VALUE}
              disabled={isLoading}
              onValueChange={(value) => handleBatchChange(value === SELECT_ALL_VALUE ? "" : value)}
            >
              <SelectTrigger id="analytics-batch-filter" aria-label="Filter Batch">
                <SelectValue placeholder="Semua Batch" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SELECT_ALL_VALUE}>Semua Batch</SelectItem>
                {filterOptions.batches.map((batch) => (
                  <SelectItem key={batch} value={String(batch)}>
                    {formatBatchLabel(batch)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="min-w-0 space-y-1.5 lg:col-span-2">
            <Label
              htmlFor="analytics-status-filter"
              className="block text-xs font-medium text-muted-foreground"
            >
              Status Peserta
            </Label>
            <Select
              value={statusFilter || SELECT_ALL_VALUE}
              disabled={isLoading}
              onValueChange={(value) =>
                handleStatusChange(value === SELECT_ALL_VALUE ? "" : (value as ParticipantStatus))
              }
            >
              <SelectTrigger id="analytics-status-filter" aria-label="Filter Status Peserta">
                <SelectValue placeholder="Semua Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SELECT_ALL_VALUE}>Semua Status</SelectItem>
                <SelectItem value="active">Aktif</SelectItem>
                <SelectItem value="inactive">Nonaktif</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-2 tabular-nums">
            <span>
              Periode aktif: <strong className="text-foreground">{appliedRange.label}</strong> ·{" "}
              {summary.completedSessions} sesi selesai · {summary.uniqueParticipants} peserta
              tercatat
            </span>
            {activeVillageLabel ? <Badge tone="info">Desa: {activeVillageLabel}</Badge> : null}
            {batchFilter ? (
              <Badge tone="info">{formatBatchLabel(Number.parseInt(batchFilter, 10))}</Badge>
            ) : null}
            {statusFilter ? (
              <Badge tone={statusFilter === "active" ? "positive" : "neutral"}>
                Status: {statusFilter === "active" ? "Aktif" : "Nonaktif"}
              </Badge>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {availableDateBounds.earliest && availableDateBounds.latest ? (
              <span className="eco-mono-label text-[11px] text-muted-foreground tabular-nums">
                Data tersedia: {formatDateDdMmYyyy(availableDateBounds.earliest)} –{" "}
                {formatDateDdMmYyyy(availableDateBounds.latest)}
              </span>
            ) : null}
            <Badge tone="neutral">Hanya Session Selesai</Badge>
            {hasAnyFilter ? (
              <Button variant="outline" size="sm" onClick={handleReset} disabled={isLoading}>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset</span>
              </Button>
            ) : null}
          </div>
        </div>
      </section>

      {errorMessage ? (
        <FeedbackBanner
          tone="error"
          message={errorMessage}
          onDismiss={() => setErrorMessage(null)}
        />
      ) : null}

      {/* Summary KPI Grid (6 cards) */}
      <section
        aria-label="Ringkasan KPI Analytics"
        className="eco-reveal eco-reveal-delay-1 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"
      >
        <div className="eco-surface rounded-xl border border-border bg-card p-4">
          <p className="eco-mono-label text-xs text-muted-foreground">Sesi Selesai</p>
          <p className="eco-metric-value mt-1.5 text-2xl font-semibold text-foreground tabular-nums">
            {summary.completedSessions}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
            {summary.totalRecords} total catatan
          </p>
        </div>

        <div className="eco-surface rounded-xl border border-brand-mid bg-brand-soft p-4">
          <p className="eco-mono-label text-xs text-accent-foreground">Attendance Rate</p>
          <p className="eco-metric-value mt-1.5 text-2xl font-semibold text-accent-foreground tabular-nums">
            {formatAttendanceRate(summary.attendanceRate)}
          </p>
          <p className="mt-1 text-[11px] text-accent-foreground/80">Present ÷ (P+E+S+A)</p>
        </div>

        <div className="eco-surface rounded-xl border border-border bg-card p-4">
          <p className="eco-mono-label text-xs text-status-positive-fg">Present</p>
          <p className="eco-metric-value mt-1.5 text-2xl font-semibold text-status-positive-fg tabular-nums">
            {summary.present}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
            {formatShareText(summary.present, totalRecords)} dari total
          </p>
        </div>

        <div className="eco-surface rounded-xl border border-border bg-card p-4">
          <p className="eco-mono-label text-xs text-status-info-fg">Excused (Izin)</p>
          <p className="eco-metric-value mt-1.5 text-2xl font-semibold text-status-info-fg tabular-nums">
            {summary.excused}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
            {formatShareText(summary.excused, totalRecords)} dari total
          </p>
        </div>

        <div className="eco-surface rounded-xl border border-border bg-card p-4">
          <p className="eco-mono-label text-xs text-status-warning-fg">Sick (Sakit)</p>
          <p className="eco-metric-value mt-1.5 text-2xl font-semibold text-status-warning-fg tabular-nums">
            {summary.sick}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
            {formatShareText(summary.sick, totalRecords)} dari total
          </p>
        </div>

        <div className="eco-surface rounded-xl border border-border bg-card p-4">
          <p className="eco-mono-label text-xs text-status-danger-fg">Absent</p>
          <p className="eco-metric-value mt-1.5 text-2xl font-semibold text-status-danger-fg tabular-nums">
            {summary.absent}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
            {formatShareText(summary.absent, totalRecords)} dari total
          </p>
        </div>
      </section>

      {/* Period-over-Period Comparison */}
      <section
        aria-label="Perbandingan Attendance Rate antarperiode"
        className="eco-surface eco-reveal eco-reveal-delay-2 min-w-0 rounded-xl border border-border bg-card p-4 sm:p-6"
      >
        <EcoCardHeader
          title="Perbandingan Antarperiode"
          description={periodComparison.description}
          stats={[
            {
              value: formatRateDelta(periodComparison.deltaPoints),
              label:
                periodComparison.direction === "up"
                  ? "Kenaikan (pp)"
                  : periodComparison.direction === "down"
                    ? "Penurunan (pp)"
                    : periodComparison.direction === "flat"
                      ? "Stabil (pp)"
                      : "Selisih (pp)",
            },
          ]}
        />

        {periodComparison.mode === "unavailable" ||
        !periodComparison.current ||
        !periodComparison.previous ? (
          <div className="mt-4 rounded-2xl border border-dashed border-border bg-secondary/50 px-4 py-5 text-sm text-muted-foreground">
            {periodComparison.description}
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="eco-inner-tile border border-brand-mid/70 bg-brand-soft/65 px-4 py-3.5">
              <p className="eco-mono-label text-[11px] text-accent-foreground">Periode Berjalan</p>
              <p className="mt-0.5 text-sm font-semibold text-foreground">
                {periodComparison.current.label}
              </p>
              <p className="eco-metric-value mt-2 text-2xl font-semibold text-accent-foreground tabular-nums">
                {formatAttendanceRate(periodComparison.current.attendanceRate)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                {periodComparison.current.completedSessions} sesi selesai ·{" "}
                {periodComparison.current.present}/{periodComparison.current.totalRecords} Present
              </p>
            </div>

            <div className="eco-inner-tile border border-border bg-secondary/75 px-4 py-3.5">
              <p className="eco-mono-label text-[11px] text-muted-foreground">Periode Pembanding</p>
              <p className="mt-0.5 text-sm font-semibold text-foreground">
                {periodComparison.previous.label}
              </p>
              <p className="eco-metric-value mt-2 text-2xl font-semibold text-foreground tabular-nums">
                {formatAttendanceRate(periodComparison.previous.attendanceRate)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                {periodComparison.previous.completedSessions} sesi selesai ·{" "}
                {periodComparison.previous.present}/{periodComparison.previous.totalRecords} Present
              </p>
            </div>

            <div
              className={
                periodComparison.direction === "up"
                  ? "eco-inner-tile border border-status-positive-fg/20 bg-status-positive-bg px-4 py-3.5"
                  : periodComparison.direction === "down"
                    ? "eco-inner-tile border border-status-danger-fg/20 bg-status-danger-bg px-4 py-3.5"
                    : "eco-inner-tile border border-border bg-status-neutral-bg px-4 py-3.5"
              }
            >
              <div className="flex items-center gap-1.5">
                {periodComparison.direction === "up" ? (
                  <TrendingUp
                    className="h-4 w-4 shrink-0 text-status-positive-fg"
                    aria-hidden="true"
                  />
                ) : periodComparison.direction === "down" ? (
                  <TrendingDown
                    className="h-4 w-4 shrink-0 text-status-danger-fg"
                    aria-hidden="true"
                  />
                ) : periodComparison.direction === "flat" ? (
                  <Minus className="h-4 w-4 shrink-0 text-status-neutral-fg" aria-hidden="true" />
                ) : (
                  <HelpCircle
                    className="h-4 w-4 shrink-0 text-status-neutral-fg"
                    aria-hidden="true"
                  />
                )}
                <p
                  className={
                    periodComparison.direction === "up"
                      ? "eco-mono-label text-[11px] text-status-positive-fg"
                      : periodComparison.direction === "down"
                        ? "eco-mono-label text-[11px] text-status-danger-fg"
                        : "eco-mono-label text-[11px] text-status-neutral-fg"
                  }
                >
                  Perubahan (Percentage Points)
                </p>
              </div>
              <p
                className={
                  periodComparison.direction === "up"
                    ? "eco-metric-value mt-2 text-2xl font-semibold text-status-positive-fg tabular-nums"
                    : periodComparison.direction === "down"
                      ? "eco-metric-value mt-2 text-2xl font-semibold text-status-danger-fg tabular-nums"
                      : "eco-metric-value mt-2 text-2xl font-semibold text-status-neutral-fg tabular-nums"
                }
              >
                {formatRateDelta(periodComparison.deltaPoints)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {periodComparison.direction === "up"
                  ? "Naik dibanding periode pembanding"
                  : periodComparison.direction === "down"
                    ? "Turun dibanding periode pembanding"
                    : periodComparison.direction === "flat"
                      ? "Stabil dibanding periode pembanding"
                      : "Salah satu periode belum memiliki catatan kehadiran"}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Distribution + Separate Closing Roll Call Breakdown */}
      <div className="eco-reveal eco-reveal-delay-2 grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section
          aria-label="Distribusi status kehadiran"
          className="eco-surface min-w-0 rounded-xl border border-border bg-card p-4 sm:p-6 lg:col-span-7"
        >
          <EcoCardHeader
            title="Komposisi Status Kehadiran"
            description="Proporsi Present, Excused, Sick, dan Absent pada periode aktif (termasuk Absent default tanpa record scan)."
          />

          <div className="mt-5">
            <div
              role="img"
              aria-label={`Komposisi status kehadiran: Present ${summary.present} (${formatShareText(summary.present, totalRecords)}), Excused ${summary.excused} (${formatShareText(summary.excused, totalRecords)}), Sick ${summary.sick} (${formatShareText(summary.sick, totalRecords)}), Absent ${summary.absent} (${formatShareText(summary.absent, totalRecords)})`}
              className="flex h-4 w-full overflow-hidden rounded-full bg-secondary ring-1 ring-inset ring-border/60"
            >
              {totalRecords > 0 ? (
                <>
                  <span
                    className="h-full bg-status-positive-fg transition-all"
                    style={{ width: `${presentShare}%` }}
                  />
                  <span
                    className="h-full bg-status-info-fg transition-all"
                    style={{ width: `${excusedShare}%` }}
                  />
                  <span
                    className="h-full bg-status-warning-fg transition-all"
                    style={{ width: `${sickShare}%` }}
                  />
                  <span
                    className="h-full bg-status-danger-fg transition-all"
                    style={{ width: `${absentShare}%` }}
                  />
                </>
              ) : null}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="eco-inner-tile bg-status-positive-bg px-3 py-2.5">
                <p className="eco-mono-label text-[11px] text-status-positive-fg">Present</p>
                <p className="mt-1 text-base font-semibold text-status-positive-fg tabular-nums">
                  {summary.present}{" "}
                  <span className="text-xs font-normal opacity-80">
                    ({formatShareText(summary.present, totalRecords)})
                  </span>
                </p>
              </div>
              <div className="eco-inner-tile bg-status-info-bg px-3 py-2.5">
                <p className="eco-mono-label text-[11px] text-status-info-fg">Excused</p>
                <p className="mt-1 text-base font-semibold text-status-info-fg tabular-nums">
                  {summary.excused}{" "}
                  <span className="text-xs font-normal opacity-80">
                    ({formatShareText(summary.excused, totalRecords)})
                  </span>
                </p>
              </div>
              <div className="eco-inner-tile bg-status-warning-bg px-3 py-2.5">
                <p className="eco-mono-label text-[11px] text-status-warning-fg">Sick</p>
                <p className="mt-1 text-base font-semibold text-status-warning-fg tabular-nums">
                  {summary.sick}{" "}
                  <span className="text-xs font-normal opacity-80">
                    ({formatShareText(summary.sick, totalRecords)})
                  </span>
                </p>
              </div>
              <div className="eco-inner-tile bg-status-danger-bg px-3 py-2.5">
                <p className="eco-mono-label text-[11px] text-status-danger-fg">Absent</p>
                <p className="mt-1 text-base font-semibold text-status-danger-fg tabular-nums">
                  {summary.absent}{" "}
                  <span className="text-xs font-normal opacity-80">
                    ({formatShareText(summary.absent, totalRecords)})
                  </span>
                </p>
              </div>
            </div>
          </div>
        </section>

        <section
          aria-label="Ringkasan Closing Roll Call"
          className="eco-surface min-w-0 rounded-xl border border-border bg-card p-4 sm:p-6 lg:col-span-5"
        >
          <EcoCardHeader
            title="Closing Roll Call"
            description="Data terpisah dari Attendance Status — hanya berlaku bagi peserta Present."
          />

          <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
            <div className="eco-inner-tile bg-status-positive-bg px-3.5 py-3">
              <div className="flex items-center gap-1.5 text-status-positive-fg">
                <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <p className="eco-mono-label text-[11px]">Sampai Selesai</p>
              </div>
              <p className="eco-metric-value mt-1.5 text-xl font-semibold text-status-positive-fg tabular-nums">
                {summary.closingRollCall.stayedUntilEnd}
              </p>
              <p className="mt-0.5 text-[11px] text-status-positive-fg/80 tabular-nums">
                {formatShareText(summary.closingRollCall.stayedUntilEnd, summary.present)} dr
                Present
              </p>
            </div>

            <div className="eco-inner-tile bg-status-warning-bg px-3.5 py-3">
              <div className="flex items-center gap-1.5 text-status-warning-fg">
                <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <p className="eco-mono-label text-[11px]">Pulang Awal</p>
              </div>
              <p className="eco-metric-value mt-1.5 text-xl font-semibold text-status-warning-fg tabular-nums">
                {summary.closingRollCall.leftEarly}
              </p>
              <p className="mt-0.5 text-[11px] text-status-warning-fg/80 tabular-nums">
                {formatShareText(summary.closingRollCall.leftEarly, summary.present)} dr Present
              </p>
            </div>

            <div className="eco-inner-tile bg-status-neutral-bg px-3.5 py-3">
              <div className="flex items-center gap-1.5 text-status-neutral-fg">
                <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <p className="eco-mono-label text-[11px]">Belum Konfirmasi</p>
              </div>
              <p className="eco-metric-value mt-1.5 text-xl font-semibold text-status-neutral-fg tabular-nums">
                {summary.closingRollCall.unconfirmed}
              </p>
              <p className="mt-0.5 text-[11px] text-status-neutral-fg/80 tabular-nums">
                {formatShareText(summary.closingRollCall.unconfirmed, summary.present)} dr Present
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Monthly Trend Visualization */}
      <div className="eco-reveal eco-reveal-delay-2">
        <MonthlyTrendChart
          points={monthlyTrends}
          overallRate={summary.attendanceRate}
          totalCompletedSessions={summary.completedSessions}
        />
      </div>

      {/* Monthly Breakdown Pill-Row Table */}
      <div className="eco-reveal eco-reveal-delay-3">
        <EcoTableCard>
          <EcoCardHeader
            title="Rincian Bulanan"
            description="Tabel pendukung grafik tren kehadiran untuk verifikasi angka per bulan."
            stats={[
              { value: monthlyTrends.length, label: "Bulan ditampilkan" },
              {
                value: formatAttendanceRate(summary.attendanceRate),
                label: "Rate keseluruhan",
              },
            ]}
          />

          <div className="mt-5 overflow-x-auto">
            <table className="eco-pill-table min-w-[740px] text-sm">
              <thead>
                <tr>
                  <th>Bulan</th>
                  <th className="text-right">Sesi Selesai</th>
                  <th className="text-right">Present</th>
                  <th className="text-right">Excused</th>
                  <th className="text-right">Sick</th>
                  <th className="text-right">Absent</th>
                  <th className="text-right">Total Catatan</th>
                  <th className="text-right">Attendance Rate</th>
                </tr>
              </thead>
              <tbody>
                {monthlyTrends.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center">
                      <p className="font-medium text-foreground">
                        Tidak ada Session Selesai pada periode terpilih
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Ubah rentang tanggal atau pilih preset &ldquo;Semua Periode&rdquo;.
                      </p>
                    </td>
                  </tr>
                ) : (
                  monthlyTrends.map((point) => (
                    <tr key={point.monthKey}>
                      <td>
                        <div className="flex min-w-0 items-center gap-3">
                          <EcoAvatarChip
                            icon={<CalendarDays className="h-4 w-4" aria-hidden="true" />}
                          />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-foreground">
                              {point.fullLabel}
                            </p>
                            <p className="eco-mono-label text-xs text-muted-foreground">
                              {point.monthKey}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="text-right font-medium text-foreground tabular-nums">
                        {point.completedSessions}
                      </td>
                      <td className="text-right font-semibold text-status-positive-fg tabular-nums">
                        {point.present}
                      </td>
                      <td className="text-right text-status-info-fg tabular-nums">
                        {point.excused}
                      </td>
                      <td className="text-right text-status-warning-fg tabular-nums">
                        {point.sick}
                      </td>
                      <td className="text-right text-status-danger-fg tabular-nums">
                        {point.absent}
                      </td>
                      <td className="text-right text-muted-foreground tabular-nums">
                        {point.totalRecords}
                      </td>
                      <td className="text-right font-semibold text-foreground tabular-nums">
                        {formatAttendanceRate(point.attendanceRate)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-4 rounded-2xl bg-secondary px-4 py-2.5 text-xs text-muted-foreground">
            Rumus Attendance Rate = Present ÷ (Present + Excused + Sick + Absent) × 100%. Hanya
            Session berstatus <strong>Selesai</strong> yang dihitung; Session Terjadwal,
            Berlangsung, dan Dibatalkan dikecualikan.
          </div>
        </EcoTableCard>
      </div>

      {/* Village / Desa Comparison Analytics */}
      <div className="eco-reveal eco-reveal-delay-3">
        <VillageComparisonChart
          villages={villageStats}
          overallRate={summary.attendanceRate}
          activeVillageFilter={villageFilter}
          onToggleVillageFilter={handleVillageChange}
          disabled={isLoading}
        />
      </div>

      {/* Participant Highlights: Top Performers & Lowest Attendance */}
      <div className="eco-reveal eco-reveal-delay-3 grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section
          aria-label="Peserta dengan kehadiran tertinggi"
          className="eco-surface min-w-0 rounded-xl border border-border bg-card p-4 sm:p-6"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 shrink-0 text-brand-strong" aria-hidden="true" />
                <h2 className="eco-display text-xl font-normal text-foreground">
                  Kehadiran Tertinggi
                </h2>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Top 5 peserta berdasarkan Attendance Rate tertinggi dan jumlah Present pada filter
                aktif.
              </p>
            </div>
            <Badge tone="positive">Top {participantStats.topPerformers.length}</Badge>
          </div>

          {participantStats.topPerformers.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-border bg-secondary/50 px-4 py-8 text-center text-xs text-muted-foreground">
              Belum ada peserta pada periode dan filter ini.
            </div>
          ) : (
            <ol className="mt-4 space-y-2.5">
              {participantStats.topPerformers.map((item, idx) => (
                <li
                  key={item.participantUuid}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-border/70 bg-secondary/55 px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="eco-mono-label flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-primary tabular-nums">
                      {idx + 1}
                    </span>
                    <EcoAvatarChip name={item.fullName} />
                    <div className="min-w-0">
                      <Link
                        to="/participants/$participantId"
                        params={{ participantId: item.participantUuid }}
                        className="block truncate rounded-sm text-sm font-semibold text-foreground hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {item.fullName}
                      </Link>
                      <p className="eco-mono-label truncate text-[11px] text-muted-foreground">
                        {item.participantId} · {item.village} · {formatBatchLabel(item.batch)}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <Badge tone={getRateBadgeTone(item.attendanceRate)}>
                      {formatAttendanceRate(item.attendanceRate)}
                    </Badge>
                    <p className="eco-mono-label mt-0.5 text-[11px] text-muted-foreground">
                      {item.present}/{item.totalSessions} Present
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section
          aria-label="Peserta dengan kehadiran terendah"
          className="eco-surface min-w-0 rounded-xl border border-border bg-card p-4 sm:p-6"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <AlertTriangle
                  className="h-4 w-4 shrink-0 text-status-warning-fg"
                  aria-hidden="true"
                />
                <h2 className="eco-display text-xl font-normal text-foreground">
                  Kehadiran Terendah
                </h2>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                5 peserta dengan Attendance Rate terendah dan jumlah Absent tertinggi untuk tindak
                lanjut.
              </p>
            </div>
            <Badge tone="warning">Bottom {participantStats.needsAttention.length}</Badge>
          </div>

          {participantStats.needsAttention.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-border bg-secondary/50 px-4 py-8 text-center text-xs text-muted-foreground">
              Belum ada peserta pada periode dan filter ini.
            </div>
          ) : (
            <ol className="mt-4 space-y-2.5">
              {participantStats.needsAttention.map((item, idx) => (
                <li
                  key={item.participantUuid}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-border/70 bg-secondary/55 px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="eco-mono-label flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-status-warning-bg text-xs font-semibold text-status-warning-fg tabular-nums">
                      {idx + 1}
                    </span>
                    <EcoAvatarChip name={item.fullName} />
                    <div className="min-w-0">
                      <Link
                        to="/participants/$participantId"
                        params={{ participantId: item.participantUuid }}
                        className="block truncate rounded-sm text-sm font-semibold text-foreground hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {item.fullName}
                      </Link>
                      <p className="eco-mono-label truncate text-[11px] text-muted-foreground">
                        {item.participantId} · {item.village} · Absent: {item.absent}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <Badge tone={getRateBadgeTone(item.attendanceRate)}>
                      {formatAttendanceRate(item.attendanceRate)}
                    </Badge>
                    <p className="eco-mono-label mt-0.5 text-[11px] text-muted-foreground">
                      {item.present}/{item.totalSessions} Present
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      {/* Full Participant Analytics Pill-Row Table */}
      <div className="eco-reveal eco-reveal-delay-3">
        <EcoTableCard>
          <EcoCardHeader
            title="Analisis Kehadiran Peserta"
            description="Daftar lengkap statistik kehadiran per peserta. Klik nama peserta untuk membuka Participant Profile & Attendance History."
            stats={[
              { value: filteredParticipants.length, label: "Peserta ditampilkan" },
              {
                value: formatAttendanceRate(summary.attendanceRate),
                label: "Rate keseluruhan",
              },
            ]}
          />

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-center print:hidden">
            <div className="relative min-w-0 sm:col-span-7 lg:col-span-8">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                aria-label="Cari peserta berdasarkan nama, ID, atau desa"
                placeholder="Cari nama, ID (GNS-01), atau desa…"
                value={participantSearch}
                onChange={(event) => {
                  setParticipantSearch(event.target.value);
                  setParticipantPage(1);
                }}
                className="w-full min-w-0 pl-10"
              />
            </div>

            <div className="min-w-0 sm:col-span-5 lg:col-span-4">
              <Select
                value={participantSort}
                onValueChange={(value) => {
                  setParticipantSort(value as ParticipantSortKey);
                  setParticipantPage(1);
                }}
              >
                <SelectTrigger aria-label="Urutkan tabel peserta">
                  <SelectValue placeholder="Urutkan peserta" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="rate_desc">Urutkan: Rate Tertinggi</SelectItem>
                  <SelectItem value="rate_asc">Urutkan: Rate Terendah</SelectItem>
                  <SelectItem value="absent_desc">Urutkan: Absent Terbanyak</SelectItem>
                  <SelectItem value="name_asc">Urutkan: Nama A–Z</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="mt-5 overflow-x-auto">
            <table className="eco-pill-table min-w-[860px] text-sm">
              <thead>
                <tr>
                  <th>Participant</th>
                  <th>Desa</th>
                  <th>Batch</th>
                  <th>Status</th>
                  <th className="text-right">Sesi</th>
                  <th className="text-right">Present</th>
                  <th className="text-right">Excused</th>
                  <th className="text-right">Sick</th>
                  <th className="text-right">Absent</th>
                  <th className="text-right">Attendance Rate</th>
                </tr>
              </thead>
              <tbody>
                {visibleParticipants.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-10 text-center">
                      <p className="font-medium text-foreground">
                        Tidak ada peserta ditemukan pada filter ini
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {participantSearch.trim()
                          ? "Coba ubah kata kunci pencarian peserta."
                          : "Sesuaikan periode atau reset filter analitik di atas."}
                      </p>
                    </td>
                  </tr>
                ) : (
                  visibleParticipants.map((item) => (
                    <tr key={item.participantUuid}>
                      <td>
                        <div className="flex min-w-0 items-center gap-3">
                          <EcoAvatarChip name={item.fullName} />
                          <div className="min-w-0">
                            <Link
                              to="/participants/$participantId"
                              params={{ participantId: item.participantUuid }}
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
                      <td className="text-foreground">{item.village}</td>
                      <td>
                        <Badge tone="neutral">{formatBatchLabel(item.batch)}</Badge>
                      </td>
                      <td>
                        <ActiveStatusBadge status={item.participantStatus} />
                      </td>
                      <td className="text-right font-medium text-foreground tabular-nums">
                        {item.totalSessions}
                      </td>
                      <td className="text-right font-semibold text-status-positive-fg tabular-nums">
                        {item.present}
                      </td>
                      <td className="text-right text-status-info-fg tabular-nums">
                        {item.excused}
                      </td>
                      <td className="text-right text-status-warning-fg tabular-nums">
                        {item.sick}
                      </td>
                      <td className="text-right text-status-danger-fg tabular-nums">
                        {item.absent}
                      </td>
                      <td className="text-right tabular-nums">
                        <Badge tone={getRateBadgeTone(item.attendanceRate)}>
                          {formatAttendanceRate(item.attendanceRate)}
                        </Badge>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {filteredParticipants.length > PARTICIPANT_PAGE_SIZE ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-3 text-xs text-muted-foreground print:hidden">
              <span className="tabular-nums">
                Menampilkan {(safeParticipantPage - 1) * PARTICIPANT_PAGE_SIZE + 1}–
                {Math.min(safeParticipantPage * PARTICIPANT_PAGE_SIZE, filteredParticipants.length)}{" "}
                dari {filteredParticipants.length} peserta
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={safeParticipantPage <= 1}
                  onClick={() => setParticipantPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sebelumnya</span>
                </Button>
                <span className="eco-mono-label tabular-nums">
                  {safeParticipantPage} / {totalParticipantPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={safeParticipantPage >= totalParticipantPages}
                  onClick={() => setParticipantPage((p) => Math.min(totalParticipantPages, p + 1))}
                >
                  <span>Berikutnya</span>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          ) : null}
        </EcoTableCard>
      </div>
    </div>
  );
}
