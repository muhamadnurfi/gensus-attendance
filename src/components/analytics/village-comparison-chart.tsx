import { Filter, MapPin } from "lucide-react";
import { EcoCardHeader } from "@/components/shared/eco-table";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { formatAttendanceRate } from "@/modules/reports/metrics";
import type { AnalyticsVillageStat } from "@/modules/reports/types";

export interface VillageComparisonChartProps {
  villages: ReadonlyArray<AnalyticsVillageStat>;
  overallRate: number | null;
  activeVillageFilter: string;
  onToggleVillageFilter?: (filterValue: string) => void;
  disabled?: boolean;
}

function getSharePercent(part: number, total: number): number {
  if (total <= 0) return 0;
  return (part / total) * 100;
}

/**
 * Eco-Tech Village / Desa Attendance Comparison visualization:
 * - Strictly groups by **Village / Desa** (never Group) and preserves blank historical values as
 *   `"Tidak Terklasifikasi"`.
 * - Displays horizontal Attendance Rate bars with an optional overall-average benchmark marker,
 *   proportional P/E/S/A strip, and explicit counts so status is never communicated by color alone.
 * - Clicking a Village toggles the active Village filter for focused drill-down.
 */
export function VillageComparisonChart({
  villages,
  overallRate,
  activeVillageFilter,
  onToggleVillageFilter,
  disabled = false,
}: VillageComparisonChartProps) {
  const topVillage = villages.find((v) => v.attendanceRate !== null) ?? null;

  return (
    <section
      aria-label="Perbandingan kehadiran per Desa (Village)"
      className="eco-surface min-w-0 max-w-full rounded-xl border border-border bg-card p-4 sm:p-6"
    >
      <EcoCardHeader
        title="Analisis per Desa (Village)"
        description="Perbandingan Attendance Rate dan distribusi status berdasarkan Village / Desa peserta. Klik salah satu desa untuk memfilter seluruh analitik."
        stats={[
          {
            value: villages.length,
            label: "Desa tercatat",
          },
          {
            value: topVillage ? formatAttendanceRate(topVillage.attendanceRate) : "N/A",
            label: topVillage ? `Tertinggi · ${topVillage.village}` : "Rate tertinggi",
          },
        ]}
      />

      {villages.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-border bg-secondary/50 px-5 py-10 text-center">
          <p className="font-medium text-foreground">
            Belum ada data kehadiran per Desa pada filter ini
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Sesuaikan periode atau reset filter Village, Batch, dan Status Peserta untuk melihat
            perbandingan antar desa.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="inline-block h-2.5 w-2.5 rounded-xs bg-brand-strong"
                />
                <span>Attendance Rate (%)</span>
              </span>
              {overallRate !== null ? (
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <span
                    aria-hidden="true"
                    className="inline-block h-3 w-0.5 rounded-full bg-foreground/60"
                  />
                  <span>Rata-rata keseluruhan ({formatAttendanceRate(overallRate)})</span>
                </span>
              ) : null}
            </div>
            {activeVillageFilter && onToggleVillageFilter ? (
              <button
                type="button"
                disabled={disabled}
                onClick={() => onToggleVillageFilter("")}
                className="eco-mono-label inline-flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-medium text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Filter className="h-3 w-3" aria-hidden="true" />
                <span>Tampilkan semua desa</span>
              </button>
            ) : null}
          </div>

          <div className="mt-4 space-y-3">
            {villages.map((item) => {
              const isSelected = activeVillageFilter === item.filterValue;
              const rateWidth = item.attendanceRate ?? 0;
              const presentPct = getSharePercent(item.present, item.totalRecords);
              const excusedPct = getSharePercent(item.excused, item.totalRecords);
              const sickPct = getSharePercent(item.sick, item.totalRecords);
              const absentPct = getSharePercent(item.absent, item.totalRecords);

              const rowContent = (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className={cn(
                          "flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                          isSelected
                            ? "bg-cta text-cta-foreground"
                            : "bg-brand-soft text-brand-strong",
                        )}
                      >
                        <MapPin className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate font-semibold text-foreground">
                            {item.village}
                          </span>
                          {item.isUnclassified ? (
                            <Badge tone="neutral">Tanpa Data Desa</Badge>
                          ) : null}
                          {isSelected ? <Badge tone="positive">Filter Aktif</Badge> : null}
                        </div>
                        <p className="eco-mono-label text-[11px] text-muted-foreground tabular-nums">
                          {item.uniqueParticipants} peserta · {item.totalRecords} catatan
                        </p>
                      </div>
                    </div>

                    <div className="text-right tabular-nums">
                      <p className="eco-metric-value text-lg font-semibold leading-tight text-foreground">
                        {formatAttendanceRate(item.attendanceRate)}
                      </p>
                      <p className="eco-mono-label text-[11px] text-muted-foreground">
                        {item.present}/{item.totalRecords} Present
                      </p>
                    </div>
                  </div>

                  {/* Horizontal Attendance Rate track + optional overall benchmark marker */}
                  <div className="relative mt-3 h-3 w-full overflow-hidden rounded-full bg-secondary ring-1 ring-inset ring-border/60">
                    {item.totalRecords > 0 ? (
                      <div
                        className={cn(
                          "h-full rounded-full transition-all",
                          isSelected ? "bg-brand-strong ring-1 ring-cta" : "bg-brand-strong/90",
                        )}
                        style={{ width: `${Math.max(rateWidth, rateWidth > 0 ? 2 : 0)}%` }}
                      />
                    ) : null}
                    {overallRate !== null ? (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-foreground/55"
                        style={{ left: `${Math.min(Math.max(overallRate, 0), 100)}%` }}
                      />
                    ) : null}
                  </div>

                  {/* Mini P/E/S/A composition strip */}
                  <div
                    aria-hidden="true"
                    className="mt-1.5 flex h-1.5 w-full overflow-hidden rounded-full bg-secondary"
                  >
                    {item.totalRecords > 0 ? (
                      <>
                        <span
                          className="h-full bg-status-positive-fg"
                          style={{ width: `${presentPct}%` }}
                        />
                        <span
                          className="h-full bg-status-info-fg"
                          style={{ width: `${excusedPct}%` }}
                        />
                        <span
                          className="h-full bg-status-warning-fg"
                          style={{ width: `${sickPct}%` }}
                        />
                        <span
                          className="h-full bg-status-danger-fg"
                          style={{ width: `${absentPct}%` }}
                        />
                      </>
                    ) : null}
                  </div>

                  {/* Explicit breakdown counts */}
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-semibold text-status-positive-fg">
                        Present: {item.present}
                      </span>
                      <span className="text-status-info-fg">Excused: {item.excused}</span>
                      <span className="text-status-warning-fg">Sick: {item.sick}</span>
                      <span className="text-status-danger-fg">Absent: {item.absent}</span>
                    </div>
                    <span className="eco-mono-label text-[11px] text-muted-foreground">
                      Roll Call Sampai Selesai: {item.closingRollCall.stayedUntilEnd}
                    </span>
                  </div>
                </>
              );

              if (onToggleVillageFilter) {
                return (
                  <button
                    key={item.filterValue}
                    type="button"
                    disabled={disabled}
                    aria-pressed={isSelected}
                    aria-label={`${item.village}: Attendance Rate ${formatAttendanceRate(item.attendanceRate)}, ${item.uniqueParticipants} peserta, Present ${item.present}, Excused ${item.excused}, Sick ${item.sick}, Absent ${item.absent}`}
                    onClick={() => onToggleVillageFilter(isSelected ? "" : item.filterValue)}
                    className={cn(
                      "block w-full min-w-0 cursor-pointer rounded-2xl border px-4 py-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isSelected
                        ? "border-brand-mid bg-brand-soft/75"
                        : "border-border/75 bg-secondary/45 hover:bg-secondary/85",
                    )}
                  >
                    {rowContent}
                  </button>
                );
              }

              return (
                <div
                  key={item.filterValue}
                  className="min-w-0 rounded-2xl border border-border/75 bg-secondary/45 px-4 py-3.5"
                >
                  {rowContent}
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
