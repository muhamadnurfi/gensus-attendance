import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface EcoCardStat {
  value: string | number;
  label: string;
}

export interface EcoCardHeaderProps {
  title: string;
  description?: string;
  stats?: EcoCardStat[];
  actions?: ReactNode;
  className?: string;
}

/**
 * Eco-Tech Schedule-inspired card header:
 * Gloock serif title on the leading edge and optional inline KPI counters
 * separated by vertical hairlines on the trailing edge.
 */
export function EcoCardHeader({
  title,
  description,
  stats,
  actions,
  className,
}: EcoCardHeaderProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <div className="min-w-0 max-w-full">
        <h2 className="eco-display break-words text-xl leading-snug tracking-tight text-foreground sm:text-2xl">
          {title}
        </h2>
        {description ? (
          <p className="mt-1 break-words text-xs leading-relaxed text-muted-foreground sm:text-sm">
            {description}
          </p>
        ) : null}
      </div>

      {stats && stats.length > 0 ? (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 sm:shrink-0 sm:gap-x-6">
          {stats.map((stat, index) => (
            <div key={stat.label} className="flex items-center gap-5 sm:gap-6">
              {index > 0 ? (
                <span aria-hidden="true" className="hidden h-8 w-px bg-border sm:block" />
              ) : null}
              <div className="flex items-baseline gap-2.5">
                <span className="text-2xl font-semibold tracking-tight text-foreground tabular-nums sm:text-[1.75rem]">
                  {stat.value}
                </span>
                <span className="max-w-[7.5rem] text-xs leading-tight text-muted-foreground">
                  {stat.label}
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0];
  if (!first) return "?";
  if (parts.length === 1) return first.slice(0, 2).toUpperCase();
  const last = parts.at(-1) ?? first;
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

export interface EcoAvatarChipProps {
  name?: string;
  icon?: ReactNode;
  className?: string;
}

/**
 * Circular avatar/initials chip (`flex-shrink: 0`) paired with two-line primary/secondary
 * cell content in Eco-Tech pill-row tables.
 */
export function EcoAvatarChip({ name, icon, className }: EcoAvatarChipProps) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold tracking-wide text-primary ring-1 ring-inset ring-brand-mid/80",
        className,
      )}
    >
      {icon ?? getInitials(name ?? "")}
    </span>
  );
}

export interface EcoTableCardProps {
  children: ReactNode;
  className?: string;
}

/**
 * Warm off-white (`#FAFBF8`) rounded 32px container card for `.eco-pill-table` lists.
 */
export function EcoTableCard({ children, className }: EcoTableCardProps) {
  return (
    <section
      className={cn(
        "eco-surface min-w-0 max-w-full overflow-x-clip rounded-xl border border-border bg-card p-4 sm:p-6",
        className,
      )}
    >
      {children}
    </section>
  );
}
