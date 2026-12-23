import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-0.5 text-xs font-medium shadow-2xs",
  {
    variants: {
      tone: {
        positive: "border-status-positive-fg/18 bg-status-positive-bg text-status-positive-fg",
        warning: "border-status-warning-fg/20 bg-status-warning-bg text-status-warning-fg",
        info: "border-status-info-fg/18 bg-status-info-bg text-status-info-fg",
        danger: "border-status-danger-fg/18 bg-status-danger-bg text-status-danger-fg",
        neutral: "border-border bg-card text-status-neutral-fg",
      },
    },
    defaultVariants: {
      tone: "neutral",
    },
  },
);

export type BadgeProps = ComponentProps<"span"> & VariantProps<typeof badgeVariants>;

export function Badge({ className, tone, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ tone, className }))} {...props} />;
}
