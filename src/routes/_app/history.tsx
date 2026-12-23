import { createFileRoute, Link } from "@tanstack/react-router";
import { CalendarDays, Clock, Eye, History, RotateCcw, Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EcoAvatarChip, EcoCardHeader, EcoTableCard } from "@/components/shared/eco-table";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDateDdMmYyyy, formatSessionTimeRange } from "@/lib/format-date";
import { getSessionHistoryFn } from "@/lib/server/reports.functions";
import { formatAttendanceRate } from "@/modules/reports/metrics";
import type { SessionHistoryResult } from "@/modules/reports/types";

const DISPLAY_PAGE_SIZE = 15;

export const Route = createFileRoute("/_app/history")({
  loader: async () =>
    getSessionHistoryFn({
      data: { page: 1, pageSize: 100, sort: "newest" },
    }),
  component: SessionHistoryPage,
});

function SessionHistoryPage() {
  const initialData = Route.useLoaderData();

  const [data, setData] = useState<SessionHistoryResult>(initialData);
  const [isCompleteDataset, setIsCompleteDataset] = useState(
    initialData.total <= initialData.items.length,
  );
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sort, setSort] = useState<"newest" | "oldest">("newest");
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    setData(initialData);
    setIsCompleteDataset(initialData.total <= initialData.items.length);
  }, [initialData]);

  const reload = useCallback(
    async (targetPage = 1) => {
      setIsLoading(true);
      try {
        const fresh = await getSessionHistoryFn({
          data: {
            page: targetPage,
            pageSize: DISPLAY_PAGE_SIZE,
            search: search.trim() || undefined,
            dateFrom: dateFrom || undefined,
            dateTo: dateTo || undefined,
            sort,
          },
        });
        setData(fresh);
      } finally {
        setIsLoading(false);
      }
    },
    [search, dateFrom, dateTo, sort],
  );

  const isFirstFilterRun = useRef(true);
  const prevSearchRef = useRef(search);
  useEffect(() => {
    if (isFirstFilterRun.current) {
      isFirstFilterRun.current = false;
      return;
    }
    setPage(1);
    if (isCompleteDataset) {
      prevSearchRef.current = search;
      return;
    }
    const isSearchTyping = prevSearchRef.current !== search;
    prevSearchRef.current = search;
    const delay = isSearchTyping ? 150 : 0;
    const timer = setTimeout(() => {
      void reload(1);
    }, delay);
    return () => clearTimeout(timer);
  }, [isCompleteDataset, reload, search]);

  const filteredAllItems = useMemo(() => {
    if (!isCompleteDataset) {
      return data.items;
    }
    const q = search.trim().toLowerCase();
    const matched = data.items.filter((item) => {
      if (q && !item.sessionName.toLowerCase().includes(q)) return false;
      if (dateFrom && item.sessionDate < dateFrom) return false;
      if (dateTo && item.sessionDate > dateTo) return false;
      return true;
    });

    return [...matched].sort((a, b) => {
      const dateCmp = a.sessionDate.localeCompare(b.sessionDate);
      const cmp = dateCmp !== 0 ? dateCmp : (a.startTime ?? "").localeCompare(b.startTime ?? "");
      return sort === "oldest" ? cmp : -cmp;
    });
  }, [isCompleteDataset, data.items, search, dateFrom, dateTo, sort]);

  const effectiveTotal = isCompleteDataset ? filteredAllItems.length : data.total;
  const totalPages = Math.max(1, Math.ceil(effectiveTotal / DISPLAY_PAGE_SIZE));
  const visibleItems = useMemo(() => {
    if (!isCompleteDataset) {
      return data.items;
    }
    const start = (page - 1) * DISPLAY_PAGE_SIZE;
    return filteredAllItems.slice(start, start + DISPLAY_PAGE_SIZE);
  }, [isCompleteDataset, data.items, filteredAllItems, page]);

  const hasFilters = Boolean(search || dateFrom || dateTo || sort !== "newest");

  function resetFilters() {
    setSearch("");
    setDateFrom("");
    setDateTo("");
    setSort("newest");
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Session History"
        description="Riwayat seluruh Session yang telah berstatus Selesai beserta ringkasan kehadirannya."
        actions={
          <Link to="/recap">
            <Button variant="outline">
              <History className="h-4 w-4" aria-hidden="true" />
              <span>Buka Monthly Recap</span>
            </Button>
          </Link>
        }
      />

      {/* Filters (PRD 14.3) */}
      <section className="eco-surface rounded-xl border border-border bg-card p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <div className="min-w-0 space-y-1 sm:col-span-2 xl:col-span-2">
            <Label htmlFor="hist-search" className="text-xs text-muted-foreground">
              Cari Session Name
            </Label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="hist-search"
                placeholder="Cari nama pengajian…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="pl-10"
              />
            </div>
          </div>

          <div className="min-w-0 space-y-1">
            <Label htmlFor="hist-from" className="text-xs text-muted-foreground">
              Tanggal Mulai
            </Label>
            <Input
              id="hist-from"
              type="date"
              value={dateFrom}
              onChange={(event) => setDateFrom(event.target.value)}
            />
          </div>

          <div className="min-w-0 space-y-1">
            <Label htmlFor="hist-to" className="text-xs text-muted-foreground">
              Tanggal Akhir
            </Label>
            <Input
              id="hist-to"
              type="date"
              value={dateTo}
              onChange={(event) => setDateTo(event.target.value)}
            />
          </div>

          <div className="min-w-0 space-y-1 sm:col-span-2 xl:col-span-1">
            <Label htmlFor="hist-sort" className="text-xs text-muted-foreground">
              Urutan
            </Label>
            <Select value={sort} onValueChange={(value) => setSort(value as "newest" | "oldest")}>
              <SelectTrigger id="hist-sort">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="newest">Terbaru</SelectItem>
                <SelectItem value="oldest">Terlama</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {hasFilters ? (
          <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
            <span>Ditemukan {effectiveTotal} Session selesai.</span>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset Filter</span>
            </button>
          </div>
        ) : null}
      </section>

      {/* History Pill-Row Table (PRD 14.2) */}
      <EcoTableCard>
        <EcoCardHeader
          title="Riwayat Session Selesai"
          description="Ringkasan hasil kehadiran pada seluruh kegiatan pengajian yang telah dilaksanakan."
          stats={[{ value: effectiveTotal, label: "Session selesai" }]}
        />

        <div className="mt-5 overflow-x-auto">
          <table className="eco-pill-table min-w-[860px] text-sm">
            <thead>
              <tr>
                <th>Session</th>
                <th>Tanggal</th>
                <th>Waktu</th>
                <th className="text-right">Total</th>
                <th className="text-right">P</th>
                <th className="text-right">S</th>
                <th className="text-right">E</th>
                <th className="text-right">A</th>
                <th className="text-right">Rate</th>
                <th className="text-right">Selesai</th>
                <th className="text-right">Detail</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && visibleItems.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-10 text-center text-muted-foreground">
                    Memuat riwayat Session…
                  </td>
                </tr>
              ) : visibleItems.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-10 text-center">
                    <p className="font-medium text-foreground">Belum ada Session Selesai</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {hasFilters
                        ? "Ubah rentang tanggal atau reset filter pencarian."
                        : "Session yang telah diselesaikan akan otomatis tampil di halaman ini."}
                    </p>
                  </td>
                </tr>
              ) : (
                visibleItems.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div className="flex min-w-0 items-center gap-3">
                        <EcoAvatarChip
                          icon={<CalendarDays className="h-4 w-4" aria-hidden="true" />}
                        />
                        <span className="truncate font-semibold text-foreground">
                          {item.sessionName}
                        </span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap font-medium text-foreground tabular-nums">
                      {formatDateDdMmYyyy(item.sessionDate)}
                    </td>
                    <td className="whitespace-nowrap text-muted-foreground tabular-nums">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {formatSessionTimeRange(item.startTime, item.endTime, {
                            includeZone: false,
                          })}
                        </span>
                      </span>
                    </td>
                    <td className="text-right tabular-nums">{item.totalParticipants}</td>
                    <td className="text-right font-semibold text-status-positive-fg tabular-nums">
                      {item.present}
                    </td>
                    <td className="text-right text-status-warning-fg tabular-nums">{item.sick}</td>
                    <td className="text-right text-status-info-fg tabular-nums">{item.excused}</td>
                    <td className="text-right text-status-danger-fg tabular-nums">{item.absent}</td>
                    <td className="text-right font-semibold text-foreground tabular-nums">
                      {formatAttendanceRate(item.attendanceRate)}
                    </td>
                    <td className="text-right text-muted-foreground tabular-nums">
                      {item.stayedTrue}/{item.present}
                    </td>
                    <td className="text-right">
                      <Link to="/sessions/$sessionId" params={{ sessionId: item.id }}>
                        <Button variant="outline" size="sm">
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Detail</span>
                        </Button>
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-4 text-xs text-muted-foreground">
            <span className="eco-mono-label tabular-nums">
              Halaman {page} dari {totalPages} ({effectiveTotal} Session)
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => {
                  const prev = Math.max(1, page - 1);
                  setPage(prev);
                  if (!isCompleteDataset) {
                    void reload(prev);
                  }
                }}
              >
                Sebelumnya
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => {
                  const next = Math.min(totalPages, page + 1);
                  setPage(next);
                  if (!isCompleteDataset) {
                    void reload(next);
                  }
                }}
              >
                Berikutnya
              </Button>
            </div>
          </div>
        ) : null}
      </EcoTableCard>
    </div>
  );
}
