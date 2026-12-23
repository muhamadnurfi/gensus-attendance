import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

const HOURS_00_TO_24 = Array.from({ length: 25 }, (_, i) => String(i).padStart(2, "0"));
const HOURS_00_TO_23 = HOURS_00_TO_24.slice(0, 24);
const MINUTES_00_TO_59 = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));

export interface TimeInput24hProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  allowMidnightEnd?: boolean;
  className?: string;
}

function parseTimeParts(value: string): { hour: string; minute: string } {
  const [rawHour = "00", rawMinute = "00"] = value.split(":");
  const hourNum = Number.parseInt(rawHour, 10);
  const minuteNum = Number.parseInt(rawMinute, 10);

  if (Number.isNaN(hourNum) || hourNum < 0 || hourNum > 24) {
    return { hour: "00", minute: "00" };
  }
  if (hourNum === 24) {
    return { hour: "24", minute: "00" };
  }
  const safeMinute = Number.isNaN(minuteNum) || minuteNum < 0 || minuteNum > 59 ? 0 : minuteNum;
  return {
    hour: String(hourNum).padStart(2, "0"),
    minute: String(safeMinute).padStart(2, "0"),
  };
}

/**
 * Locale-independent 24-hour time picker (00.00–24.00) with no AM/PM ambiguity.
 */
export function TimeInput24h({
  id,
  label,
  value,
  onChange,
  allowMidnightEnd = true,
  className,
}: TimeInput24hProps) {
  const { hour, minute } = parseTimeParts(value);
  const hours = allowMidnightEnd ? HOURS_00_TO_24 : HOURS_00_TO_23;
  const isHour24 = hour === "24";

  function handleHourChange(nextHour: string) {
    if (nextHour === "24") {
      onChange("24:00");
      return;
    }
    onChange(`${nextHour}:${minute}`);
  }

  function handleMinuteChange(nextMinute: string) {
    if (isHour24) {
      onChange("24:00");
      return;
    }
    onChange(`${hour}:${nextMinute}`);
  }

  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      <Select value={hour} onValueChange={handleHourChange}>
        <SelectTrigger
          id={id}
          aria-label={`Jam ${label} (00 sampai ${allowMidnightEnd ? "24" : "23"})`}
          className="tabular-nums"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {hours.map((h) => (
            <SelectItem key={h} value={h} className="tabular-nums">
              {h}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <span aria-hidden="true" className="select-none font-semibold text-muted-foreground">
        .
      </span>
      <Select
        value={isHour24 ? "00" : minute}
        disabled={isHour24}
        onValueChange={handleMinuteChange}
      >
        <SelectTrigger id={`${id}-minute`} aria-label={`Menit ${label}`} className="tabular-nums">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {(isHour24 ? ["00"] : MINUTES_00_TO_59).map((m) => (
            <SelectItem key={m} value={m} className="tabular-nums">
              {m}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
