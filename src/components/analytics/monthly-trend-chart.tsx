import { useEffect, useState } from "react";
import { EcoCardHeader } from "@/components/shared/eco-table";
import { cn } from "@/lib/utils";
import { formatAttendanceRate } from "@/modules/reports/metrics";
import type { AnalyticsMonthlyTrendPoint } from "@/modules/reports/types";

export interface MonthlyTrendChartProps {
  points: ReadonlyArray<AnalyticsMonthlyTrendPoint>;
  overallRate: number | null;
  totalCompletedSessions: number;
}

function getSharePercent(part: number, total: number): number {
  if (total <= 0) return 0;
  return (part / total) * 100;
}

/**
 * Eco-Tech Monthly Attendance Trend visualization (zero heavy external charting dependency):
 * - Displays Attendance Rate (%) per calendar month with 0-100% reference gridlines.
 * - Pairs each monthly bar with a compact proportional status composition bar (P/E/S/A).
 * - Supports keyboard/mouse month selection to inspect exact breakdowns without clipping tooltips.
 */
export function MonthlyTrendChart({
  points,
  overallRate,
  totalCompletedSessions,
}: MonthlyTrendChartProps) {
  const defaultSelectedKey =
    [...points].reverse().find((p) => p.completedSessions > 0)?.monthKey ??
    points[points.length - 1]?.monthKey ??
    null;

  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(defaultSelectedKey);

  useEffect(() => {
    setSelectedMonthKey((prev) => {
      if (prev && points.some((p) => p.monthKey === prev)) {
        return prev;
      }
      return (
        [...points].reverse().find((p) => p.completedSessions > 0)?.monthKey ??
        points[points.length - 1]?.monthKey ??
        null
      );
    });
  }, [points]);

  const activePoint =
    points.find((p) => p.monthKey === selectedMonthKey) ?? points[points.length - 1] ?? null;

  return (
    <section
      aria-label="Grafik tren kehadiran bulanan"
      className="eco-surface min-w-0 max-w-full rounded-xl border border-border bg-card p-4 sm:p-6"
    >
      <EcoCardHeader
        title="Tren Kehadiran Bulanan"
        description="Persentase kehadiran dan komposisi status per bulan pada seluruh Session Selesai."
        stats={[
          {
            value: formatAttendanceRate(overallRate),
            label: "Rata-rata periode",
          },
          {
            value: totalCompletedSessions,
            label: "Sesi selesai",
          },
        ]}
      />

      {points.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-border bg-secondary/50 px-5 py-10 text-center">
          <p className="font-medium text-foreground">
            Belum ada data tren bulanan pada periode ini
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Hanya Session berstatus Selesai yang dihitung dalam grafik tren kehadiran.
          </p>
        </div>
      ) : (
        <>
          {/* Legend (color paired with explicit text labels for WCAG 2.2 AA) */}
          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block h-2.5 w-2.5 rounded-xs bg-brand-strong"
              />
              <span>Attendance Rate (%)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block h-2.5 w-2.5 rounded-full bg-status-positive-fg"
              />
              <span>Present</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block h-2.5 w-2.5 rounded-full bg-status-info-fg"
              />
              <span>Excused</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block h-2.5 w-2.5 rounded-full bg-status-warning-fg"
              />
              <span>Sick</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block h-2.5 w-2.5 rounded-full bg-status-danger-fg"
              />
              <span>Absent</span>
            </span>
          </div>

          {/* Scroll-isolated bar chart container */}
          <div className="mt-4 max-w-full overflow-x-auto pb-2">
            <div
              className="relative min-w-0 pt-3"
              style={{ minWidth: `${Math.max(points.length * 76, 360)}px` }}
            >
              {/* 0% - 100% horizontal reference lines */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-9 flex h-44 flex-col justify-between"
              >
                {[100, 75, 50, 25, 0].map((tick) => (
                  <div key={tick} className="flex items-center gap-2">
                    <span className="eco-mono-label w-8 shrink-0 text-right text-[10px] text-muted-foreground/80 tabular-nums">
                      {tick}%
                    </span>
                    <div className="h-px flex-1 bg-border/60" />
                  </div>
                ))}
              </div>

              {/* Monthly interactive bar columns */}
              <div
                className="relative z-10 grid items-end gap-2 pl-10 sm:gap-3"
                style={{
                  gridTemplateColumns: `repeat(${points.length}, minmax(60px, 1fr))`,
                }}
              >
                {points.map((point) => {
                  const isSelected = activePoint?.monthKey === point.monthKey;
                  const rateHeight = point.attendanceRate ?? 0;
                  const hasSessions = point.completedSessions > 0;
                  const presentPct = getSharePercent(point.present, point.totalRecords);
                  const excusedPct = getSharePercent(point.excused, point.totalRecords);
                  const sickPct = getSharePercent(point.sick, point.totalRecords);
                  const absentPct = getSharePercent(point.absent, point.totalRecords);

                  return (
                    <button
                      key={point.monthKey}
                      type="button"
                      onClick={() => setSelectedMonthKey(point.monthKey)}
                      aria-pressed={isSelected}
                      aria-label={`${point.fullLabel}: Attendance Rate ${formatAttendanceRate(point.attendanceRate)}, ${point.completedSessions} sesi selesai, Present ${point.present}, Excused ${point.excused}, Sick ${point.sick}, Absent ${point.absent}`}
                      className={cn(
                        "group flex min-w-0 cursor-pointer flex-col items-center gap-1.5 rounded-2xl px-1 py-1.5 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        isSelected ? "bg-brand-soft/80" : "hover:bg-secondary/80",
                      )}
                    >
                      <span className="eco-mono-label whitespace-nowrap text-[11px] font-semibold text-foreground tabular-nums">
                        {formatAttendanceRate(point.attendanceRate)}
                      </span>

                      <div className="flex h-44 w-full max-w-12 items-end rounded-xl bg-secondary/90 p-1 ring-1 ring-inset ring-border/50">
                        {hasSessions ? (
                          <div
                            className={cn(
                              "w-full rounded-lg transition-colors",
                              isSelected
                                ? "bg-brand-strong ring-2 ring-cta/80"
                                : "bg-brand-strong/85 group-hover:bg-brand-strong",
                            )}
                            style={{
                              height: `${Math.max(rateHeight, 4)}%`,
                            }}
                          />
                        ) : (
                          <div className="h-1 w-full rounded-full bg-border/60" />
                        )}
                      </div>

                      {/* Mini P/E/S/A stacked composition bar */}
                      <div
                        aria-hidden="true"
                        className="flex h-1.5 w-full max-w-12 overflow-hidden rounded-full bg-secondary"
                      >
                        {point.totalRecords > 0 ? (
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

                      <span className="eco-mono-label text-[11px] font-medium leading-tight text-foreground">
                        {point.label}
                      </span>
                      <span className="eco-mono-label text-[10px] text-muted-foreground tabular-nums">
                        {point.completedSessions} sesi
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Selected Month Inspector Strip */}
          {activePoint ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/80 bg-secondary/75 px-4 py-3 text-xs">
              <div className="min-w-0">
                <p className="font-semibold text-foreground">
                  {activePoint.fullLabel}{" "}
                  <span className="eco-mono-label font-normal text-muted-foreground">
                    · {activePoint.completedSessions} sesi selesai ({activePoint.totalRecords}{" "}
                    catatan)
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
                <span className="font-semibold text-status-positive-fg">
                  Present: {activePoint.present}
                </span>
                <span className="font-medium text-status-info-fg">
                  Excused: {activePoint.excused}
                </span>
                <span className="font-medium text-status-warning-fg">Sick: {activePoint.sick}</span>
                <span className="font-medium text-status-danger-fg">
                  Absent: {activePoint.absent}
                </span>
                <span className="eco-mono-label rounded-full bg-brand-soft px-2.5 py-0.5 font-semibold text-primary">
                  Rate {formatAttendanceRate(activePoint.attendanceRate)}
                </span>
              </div>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
