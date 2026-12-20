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
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow ? (
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">{eyebrow}</p>
        ) : null}
        <div
          className={
            eyebrow
              ? "mt-1 flex flex-wrap items-center gap-2.5"
              : "flex flex-wrap items-center gap-2.5"
          }
        >
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
          {titleBadge}
        </div>
        {description ? (
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
