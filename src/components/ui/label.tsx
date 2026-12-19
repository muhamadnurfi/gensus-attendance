import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export type LabelProps = ComponentProps<"label">;

export function Label({ className, ...props }: LabelProps) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: Reusable label primitive always paired via htmlFor or children by callers.
    <label
      className={cn("block text-sm font-medium leading-none text-foreground", className)}
      {...props}
    />
  );
}
