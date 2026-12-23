import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export type InputProps = ComponentProps<"input">;

export function Input({ className, type = "text", ...props }: InputProps) {
  const isDateLike = type === "date" || type === "time" || type === "datetime-local";

  return (
    <input
      type={type}
      className={cn(
        isDateLike ? "block appearance-none tabular-nums" : "flex",
        "h-11 w-full min-w-0 max-w-full rounded-lg border border-input bg-field px-3.5 py-2 text-base text-field-foreground shadow-2xs transition-colors placeholder:text-muted-foreground/80 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm",
        className,
      )}
      {...props}
    />
  );
}
