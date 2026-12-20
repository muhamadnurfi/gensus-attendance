import { createFileRoute, Link } from "@tanstack/react-router";
import { Eye, History, RotateCcw, Search } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { getSessionHistoryFn } from "@/lib/server/reports.functions";
import { formatAttendanceRate } from "@/modules/reports/metrics";
import type { SessionHistoryResult } from "@/modules/reports/types";

const DISPLAY_PAGE_SIZE = 15;

function formatDateDmy(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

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
      const cmp = dateCmp !== 0 ? dateCmp : a.startTime.localeCompare(b.startTime);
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
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Session History</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Riwayat seluruh Session yang telah berstatus Selesai beserta ringkasan kehadirannya.
          </p>
        </div>
        <Link to="/recap">
          <Button variant="outline">
            <History className="h-4 w-4" aria-hidden="true" />
            <span>Buka Monthly Recap</span>
          </Button>
        </Link>
      </div>

      {/* Filters (PRD 14.3) */}
      <section className="rounded-xl border border-border bg-card p-4 shadow-2xs">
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
            <Select
              id="hist-sort"
              value={sort}
              onChange={(event) => setSort(event.target.value as "newest" | "oldest")}
            >
              <option value="newest">Terbaru</option>
              <option value="oldest">Terlama</option>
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

      {/* History Table (PRD 14.2) */}
      <section className="overflow-hidden rounded-xl border border-border bg-card shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Session Name</th>
                <th className="px-4 py-3">Tanggal & Waktu</th>
                <th className="px-3 py-3 text-right">Total</th>
                <th className="px-3 py-3 text-right">Present</th>
                <th className="px-3 py-3 text-right">Sick</th>
                <th className="px-3 py-3 text-right">Excused</th>
                <th className="px-3 py-3 text-right">Absent</th>
                <th className="px-3 py-3 text-right">Rate</th>
                <th className="px-3 py-3 text-right">Sampai Akhir</th>
                <th className="px-4 py-3 text-right">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading && visibleItems.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-muted-foreground">
                    Memuat riwayat Session…
                  </td>
                </tr>
              ) : visibleItems.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center">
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
                  <tr key={item.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-medium text-foreground">{item.sessionName}</td>
                    <td className="px-4 py-3 text-muted-foreground tabular-nums">
                      <div>{formatDateDmy(item.sessionDate)}</div>
                      <div className="text-xs">
                        {item.startTime.slice(0, 5)}–{item.endTime.slice(0, 5)} WIB
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">{item.totalParticipants}</td>
                    <td className="px-3 py-3 text-right font-medium text-status-positive-fg tabular-nums">
                      {item.present}
                    </td>
                    <td className="px-3 py-3 text-right text-status-warning-fg tabular-nums">
                      {item.sick}
                    </td>
                    <td className="px-3 py-3 text-right text-status-info-fg tabular-nums">
                      {item.excused}
                    </td>
                    <td className="px-3 py-3 text-right text-status-danger-fg tabular-nums">
                      {item.absent}
                    </td>
                    <td className="px-3 py-3 text-right font-semibold text-foreground tabular-nums">
                      {formatAttendanceRate(item.attendanceRate)}
                    </td>
                    <td className="px-3 py-3 text-right text-muted-foreground tabular-nums">
                      {item.stayedTrue}/{item.present}
                    </td>
                    <td className="px-4 py-3 text-right">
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
          <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs text-muted-foreground">
            <span className="tabular-nums">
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
      </section>
    </div>
  );
}
