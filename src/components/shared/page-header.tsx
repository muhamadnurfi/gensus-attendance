import type { ReactNode } from "react";

export interface PageHeaderProps {
  eyebrow?: string;
  title: string;
  titleBadge?: ReactNode;
  description?: string;
  actions?: ReactNode;
}

/**
 * Shared consistent PageHeader pattern (DESIGN.md Section 4 & 10).
 */
export function PageHeader({ eyebrow, title, titleBadge, description, actions }: PageHeaderProps) {
  return (
    <div className="flex min-w-0 max-w-full flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 max-w-full flex-1">
        {eyebrow ? (
          <p className="eco-mono-label text-xs font-semibold uppercase tracking-widest text-foreground/80">
            {eyebrow}
          </p>
        ) : null}
        <div
          className={
            eyebrow
              ? "mt-1.5 flex flex-wrap items-center gap-2.5"
              : "flex flex-wrap items-center gap-2.5"
          }
        >
          <h1 className="eco-display break-words text-2xl font-medium leading-[1.12] text-foreground sm:text-[1.85rem] sm:leading-[1.08]">
            {title}
          </h1>
          {titleBadge}
        </div>
        {description ? (
          <p className="mt-1.5 max-w-2xl break-words text-sm text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}
