import { createFileRoute } from "@tanstack/react-router";
import {
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Printer,
  RotateCcw,
  Search,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { EcoCardHeader, EcoTableCard } from "@/components/shared/eco-table";
import { PageHeader } from "@/components/shared/page-header";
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
import type { AttendanceStatus } from "@/lib/db/schema";
import { exportMonthlyRecapExcel, exportMonthlyRecapPdf } from "@/lib/export/monthly-recap-export";
import { getMonthlyRecapFn } from "@/lib/server/reports.functions";
import { hasPermission } from "@/modules/auth-access/permissions";
import { calculateAttendanceRate, formatAttendanceRate } from "@/modules/reports/metrics";
import type { MonthlyRecapResult } from "@/modules/reports/types";

function getCurrentJakartaPeriod(): { month: number; year: number } {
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

const MONTHS = [
  { value: 1, label: "Januari" },
  { value: 2, label: "Februari" },
  { value: 3, label: "Maret" },
  { value: 4, label: "April" },
  { value: 5, label: "Mei" },
  { value: 6, label: "Juni" },
  { value: 7, label: "Juli" },
  { value: 8, label: "Agustus" },
  { value: 9, label: "September" },
  { value: 10, label: "Oktober" },
  { value: 11, label: "November" },
  { value: 12, label: "Desember" },
] as const;

export const Route = createFileRoute("/_app/recap")({
  loader: async () => {
    const { month, year } = getCurrentJakartaPeriod();
    return getMonthlyRecapFn({ data: { month, year } });
  },
  component: MonthlyRecapPage,
});

function CellStatusPill({ status }: { status: AttendanceStatus | null }) {
  if (status === "present") return <Badge tone="positive">P</Badge>;
  if (status === "sick") return <Badge tone="warning">S</Badge>;
  if (status === "excused") return <Badge tone="info">E</Badge>;
  if (status === "absent") return <Badge tone="danger">A</Badge>;
  return <span className="text-xs text-muted-foreground">—</span>;
}

function MonthlyRecapPage() {
  const initialData = Route.useLoaderData();
  const { actor } = Route.useRouteContext();
  const canExport = hasPermission(actor.role, "report:export");

  const [baseRecap, setBaseRecap] = useState<MonthlyRecapResult>(initialData);
  const [month, setMonth] = useState(initialData.month);
  const [year, setYear] = useState(initialData.year);
  const [participantSearch, setParticipantSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState("");
  const [villageFilter, setVillageFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"" | AttendanceStatus>("");
  const [isLoading, setIsLoading] = useState(false);
  const [exporting, setExporting] = useState<"excel" | "pdf" | null>(null);

  // Cache loaded periods in memory so switching back to a viewed month is instant (0 ms).
  const periodCacheRef = useRef<Map<string, MonthlyRecapResult>>(
    new Map([[`${initialData.year}-${initialData.month}`, initialData]]),
  );

  useEffect(() => {
    const key = `${initialData.year}-${initialData.month}`;
    periodCacheRef.current.set(key, initialData);
    setBaseRecap(initialData);
    setMonth(initialData.month);
    setYear(initialData.year);
  }, [initialData]);

  // Only hit the database when month or year changes (0 ms debounce).
  const isFirstPeriodRun = useRef(true);
  useEffect(() => {
    if (isFirstPeriodRun.current) {
      isFirstPeriodRun.current = false;
      return;
    }
    const key = `${year}-${month}`;
    const cached = periodCacheRef.current.get(key);
    if (cached) {
      setBaseRecap(cached);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    void getMonthlyRecapFn({ data: { month, year } })
      .then((fresh) => {
        if (cancelled) return;
        periodCacheRef.current.set(key, fresh);
        setBaseRecap(fresh);
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [month, year]);

  // Instant 0 ms client-side filtering for Participant, Kelompok, Desa, and Attendance Status.
  const recap = useMemo<MonthlyRecapResult>(() => {
    const q = participantSearch.trim().toLowerCase();
    if (!q && !groupFilter && !villageFilter && !statusFilter) {
      return baseRecap;
    }

    const filteredRows = baseRecap.rows.filter((row) => {
      if (groupFilter && row.group !== groupFilter) return false;
      if (villageFilter && row.village !== villageFilter) return false;
      if (
        q &&
        !row.fullName.toLowerCase().includes(q) &&
        !row.participantId.toLowerCase().includes(q)
      ) {
        return false;
      }
      if (statusFilter && !row.cells.some((cell) => cell.attendanceStatus === statusFilter)) {
        return false;
      }
      return true;
    });

    let totalPresent = 0;
    let totalSick = 0;
    let totalExcused = 0;
    let totalAbsent = 0;
    for (const row of filteredRows) {
      totalPresent += row.totalPresent;
      totalSick += row.totalSick;
      totalExcused += row.totalExcused;
      totalAbsent += row.totalAbsent;
    }
    const grandTotalRecords = totalPresent + totalSick + totalExcused + totalAbsent;

    return {
      ...baseRecap,
      rows: filteredRows,
      summary: {
        completedSessionsCount: baseRecap.summary.completedSessionsCount,
        participantsCount: filteredRows.length,
        totalPresent,
        totalSick,
        totalExcused,
        totalAbsent,
        overallAttendanceRate: calculateAttendanceRate(totalPresent, grandTotalRecords),
      },
    };
  }, [baseRecap, participantSearch, groupFilter, villageFilter, statusFilter]);

  async function handleExportExcel() {
    if (exporting) return;
    setExporting("excel");
    try {
      await exportMonthlyRecapExcel(recap);
    } finally {
      setExporting(null);
    }
  }

  async function handleExportPdf() {
    if (exporting) return;
    setExporting("pdf");
    try {
      await exportMonthlyRecapPdf(recap);
    } finally {
      setExporting(null);
    }
  }

  const currentYear = getCurrentJakartaPeriod().year;
  const yearOptions = [currentYear - 2, currentYear - 1, currentYear, currentYear + 1];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Monthly Recap — ${recap.periodLabel}`}
        description="Rekapitulasi kehadiran bulanan berdasarkan Session terlaksana (Session Dibatalkan & belum selesai tidak dihitung)."
        actions={
          canExport ? (
            <div className="flex flex-wrap gap-2 print:hidden">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" disabled={exporting !== null}>
                    {exporting !== null ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Download className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>{exporting !== null ? "Mengekspor…" : "Export"}</span>
                    <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuLabel>Export Monthly Recap</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    disabled={exporting !== null}
                    onSelect={() => void handleExportExcel()}
                  >
                    <FileSpreadsheet aria-hidden="true" />
                    <span>Export Excel (.xlsx)</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={exporting !== null}
                    onSelect={() => void handleExportPdf()}
                  >
                    <FileText aria-hidden="true" />
                    <span>Export PDF (.pdf)</span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => window.print()}>
                    <Printer aria-hidden="true" />
                    <span>Print / Cetak</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ) : undefined
        }
      />

      {/* Filters (PRD 15.3) */}
      <section className="eco-surface rounded-xl border border-border bg-card p-4 sm:p-5 print:hidden">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <div className="space-y-1">
            <Label htmlFor="recap-month" className="text-xs text-muted-foreground">
              Bulan
            </Label>
            <Select
              value={String(month)}
              onValueChange={(value) => setMonth(Number.parseInt(value, 10))}
            >
              <SelectTrigger id="recap-month">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MONTHS.map((m) => (
                  <SelectItem key={m.value} value={String(m.value)}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="recap-year" className="text-xs text-muted-foreground">
              Tahun
            </Label>
            <Select
              value={String(year)}
              onValueChange={(value) => setYear(Number.parseInt(value, 10))}
            >
              <SelectTrigger id="recap-year">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {yearOptions.map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="recap-search" className="text-xs text-muted-foreground">
              Participant
            </Label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="recap-search"
                placeholder="ID atau nama…"
                value={participantSearch}
                onChange={(event) => setParticipantSearch(event.target.value)}
                className="pl-9"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="recap-group" className="text-xs text-muted-foreground">
              Kelompok
            </Label>
            <Select
              value={groupFilter || SELECT_ALL_VALUE}
              onValueChange={(value) => setGroupFilter(value === SELECT_ALL_VALUE ? "" : value)}
            >
              <SelectTrigger id="recap-group">
                <SelectValue placeholder="Semua Kelompok" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SELECT_ALL_VALUE}>Semua Kelompok</SelectItem>
                {recap.filterOptions.groups.map((g) => (
                  <SelectItem key={g} value={g}>
                    {g}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="recap-village" className="text-xs text-muted-foreground">
              Desa
            </Label>
            <Select
              value={villageFilter || SELECT_ALL_VALUE}
              onValueChange={(value) => setVillageFilter(value === SELECT_ALL_VALUE ? "" : value)}
            >
              <SelectTrigger id="recap-village">
                <SelectValue placeholder="Semua Desa" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SELECT_ALL_VALUE}>Semua Desa</SelectItem>
                {recap.filterOptions.villages.map((v) => (
                  <SelectItem key={v} value={v}>
                    {v}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="recap-status" className="text-xs text-muted-foreground">
              Attendance Status
            </Label>
            <Select
              value={statusFilter || SELECT_ALL_VALUE}
              onValueChange={(value) =>
                setStatusFilter(value === SELECT_ALL_VALUE ? "" : (value as AttendanceStatus))
              }
            >
              <SelectTrigger id="recap-status">
                <SelectValue placeholder="Semua Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SELECT_ALL_VALUE}>Semua Status</SelectItem>
                <SelectItem value="present">Present</SelectItem>
                <SelectItem value="sick">Sick</SelectItem>
                <SelectItem value="excused">Excused</SelectItem>
                <SelectItem value="absent">Absent</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {participantSearch || groupFilter || villageFilter || statusFilter ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="tabular-nums">
              Menampilkan {recap.rows.length} dari {baseRecap.rows.length} Participant pada periode{" "}
              {recap.periodLabel} (export mengikuti filter aktif).
            </span>
            <button
              type="button"
              onClick={() => {
                setParticipantSearch("");
                setGroupFilter("");
                setVillageFilter("");
                setStatusFilter("");
              }}
              className="inline-flex items-center gap-1 rounded font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset Filter</span>
            </button>
          </div>
        ) : null}
      </section>

      {/* Period Summary KPIs */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="eco-surface rounded-xl border border-border bg-card p-4">
          <p className="eco-mono-label text-xs text-muted-foreground">Session Terlaksana</p>
          <p className="eco-metric-value mt-1.5 text-2xl font-semibold tabular-nums">
            {recap.summary.completedSessionsCount}
          </p>
        </div>
        <div className="eco-surface rounded-xl border border-border bg-card p-4">
          <p className="eco-mono-label text-xs text-status-positive-fg">Present</p>
          <p className="eco-metric-value mt-1.5 text-2xl font-semibold text-status-positive-fg tabular-nums">
            {recap.summary.totalPresent}
          </p>
        </div>
        <div className="eco-surface rounded-xl border border-border bg-card p-4">
          <p className="eco-mono-label text-xs text-status-warning-fg">Sick</p>
          <p className="eco-metric-value mt-1.5 text-2xl font-semibold text-status-warning-fg tabular-nums">
            {recap.summary.totalSick}
          </p>
        </div>
        <div className="eco-surface rounded-xl border border-border bg-card p-4">
          <p className="eco-mono-label text-xs text-status-info-fg">Excused</p>
          <p className="eco-metric-value mt-1.5 text-2xl font-semibold text-status-info-fg tabular-nums">
            {recap.summary.totalExcused}
          </p>
        </div>
        <div className="eco-surface rounded-xl border border-border bg-card p-4">
          <p className="eco-mono-label text-xs text-status-danger-fg">Absent</p>
          <p className="eco-metric-value mt-1.5 text-2xl font-semibold text-status-danger-fg tabular-nums">
            {recap.summary.totalAbsent}
          </p>
        </div>
        <div className="eco-surface rounded-xl border border-brand-mid bg-brand-soft p-4">
          <p className="eco-mono-label text-xs text-accent-foreground">Attendance Rate</p>
          <p className="eco-metric-value mt-1.5 text-2xl font-semibold text-accent-foreground tabular-nums">
            {formatAttendanceRate(recap.summary.overallAttendanceRate)}
          </p>
        </div>
      </section>

      {/* Compact Recap Matrix Table (PRD 15.2 — kept compact for multi-session horizontal readability) */}
      <EcoTableCard>
        <EcoCardHeader
          title={`Rekapitulasi ${recap.periodLabel}`}
          description="Matriks compact per sesi terlaksana untuk memudahkan pembandingan lintas tanggal."
          stats={[
            { value: recap.rows.length, label: "Participant" },
            {
              value: formatAttendanceRate(recap.summary.overallAttendanceRate),
              label: "Overall rate",
            },
          ]}
        />

        <div className="mt-5 overflow-x-auto rounded-2xl border border-border/70">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="border-b border-border bg-secondary/70 text-xs font-medium text-muted-foreground">
              <tr>
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">Participant</th>
                <th className="px-3 py-3">Kelompok / Desa</th>
                {recap.sessions.map((s) => (
                  <th
                    key={s.id}
                    className="px-2.5 py-3 text-center tabular-nums"
                    title={`${s.sessionName} (${s.sessionDate})`}
                  >
                    <div>
                      {s.sessionDate.slice(8)}/{s.sessionDate.slice(5, 7)}
                    </div>
                  </th>
                ))}
                <th className="px-2.5 py-3 text-right">P</th>
                <th className="px-2.5 py-3 text-right">S</th>
                <th className="px-2.5 py-3 text-right">E</th>
                <th className="px-2.5 py-3 text-right">A</th>
                <th className="px-2.5 py-3 text-right">Sesi</th>
                <th className="px-4 py-3 text-right">Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {isLoading && recap.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={9 + recap.sessions.length}
                    className="px-4 py-10 text-center text-muted-foreground"
                  >
                    Memuat rekapitulasi bulanan…
                  </td>
                </tr>
              ) : recap.rows.length === 0 ? (
                <tr>
                  <td colSpan={9 + recap.sessions.length} className="px-4 py-10 text-center">
                    <p className="font-medium text-foreground">
                      Tidak ada data rekap untuk filter ini
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Pilih bulan/tahun lain atau reset filter tambahan.
                    </p>
                  </td>
                </tr>
              ) : (
                recap.rows.map((row) => (
                  <tr
                    key={row.participantUuid}
                    className="odd:bg-secondary/50 even:bg-card hover:bg-accent/60"
                  >
                    <td className="eco-mono-label px-4 py-2.5 font-mono text-xs font-medium text-foreground">
                      {row.participantId}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-foreground">{row.fullName}</td>
                    <td className="px-3 py-2.5 text-xs text-muted-foreground">
                      {[row.group, row.village].filter(Boolean).join(" · ")}
                    </td>
                    {row.cells.map((cell) => (
                      <td key={cell.sessionId} className="px-2.5 py-2.5 text-center">
                        <CellStatusPill status={cell.attendanceStatus} />
                      </td>
                    ))}
                    <td className="px-2.5 py-2.5 text-right font-semibold text-status-positive-fg tabular-nums">
                      {row.totalPresent}
                    </td>
                    <td className="px-2.5 py-2.5 text-right text-status-warning-fg tabular-nums">
                      {row.totalSick}
                    </td>
                    <td className="px-2.5 py-2.5 text-right text-status-info-fg tabular-nums">
                      {row.totalExcused}
                    </td>
                    <td className="px-2.5 py-2.5 text-right text-status-danger-fg tabular-nums">
                      {row.totalAbsent}
                    </td>
                    <td className="px-2.5 py-2.5 text-right text-muted-foreground tabular-nums">
                      {row.totalSessions}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold text-foreground tabular-nums">
                      {formatAttendanceRate(row.attendanceRate)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-4 rounded-2xl bg-secondary px-4 py-2.5 text-xs text-muted-foreground">
          Keterangan: <strong>P</strong> = Present · <strong>S</strong> = Sick · <strong>E</strong>{" "}
          = Excused · <strong>A</strong> = Absent · Rumus Rate = Present / Total Session Terlaksana
          × 100% (N/A jika 0).
        </div>
      </EcoTableCard>
    </div>
  );
}
