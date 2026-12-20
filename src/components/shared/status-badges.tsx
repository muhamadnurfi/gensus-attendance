import {
  Ban,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  FileText,
  HelpCircle,
  LogOut,
  Radio,
  Thermometer,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type {
  AccountStatus,
  AttendanceStatus,
  ParticipantStatus,
  SessionStatus,
} from "@/lib/db/schema";

const SESSION_STATUS_META: Record<
  SessionStatus,
  { label: string; tone: "info" | "positive" | "neutral" | "danger"; icon: typeof Clock }
> = {
  scheduled: { label: "Terjadwal", tone: "info", icon: Clock },
  ongoing: { label: "Berlangsung", tone: "positive", icon: Radio },
  completed: { label: "Selesai", tone: "neutral", icon: CheckCircle2 },
  cancelled: { label: "Dibatalkan", tone: "danger", icon: Ban },
};

const ATTENDANCE_STATUS_META: Record<
  AttendanceStatus,
  { label: string; tone: "positive" | "warning" | "info" | "danger"; icon: typeof Check }
> = {
  present: { label: "Present", tone: "positive", icon: Check },
  sick: { label: "Sick", tone: "warning", icon: Thermometer },
  excused: { label: "Excused", tone: "info", icon: FileText },
  absent: { label: "Absent", tone: "danger", icon: XCircle },
};

export function SessionStatusBadge({ status }: { status: SessionStatus }) {
  const meta = SESSION_STATUS_META[status];
  const Icon = meta.icon;
  return (
    <Badge tone={meta.tone}>
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
    </Badge>
  );
}

export function AttendanceStatusBadge({ status }: { status: AttendanceStatus }) {
  const meta = ATTENDANCE_STATUS_META[status];
  const Icon = meta.icon;
  return (
    <Badge tone={meta.tone}>
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
    </Badge>
  );
}

export function ActiveStatusBadge({ status }: { status: ParticipantStatus | AccountStatus }) {
  return status === "active" ? (
    <Badge tone="positive">
      <Circle className="h-2 w-2 fill-current shrink-0" aria-hidden="true" />
      <span>Aktif</span>
    </Badge>
  ) : (
    <Badge tone="neutral">
      <Circle className="h-2 w-2 shrink-0" aria-hidden="true" />
      <span>Nonaktif</span>
    </Badge>
  );
}

export function StayedUntilEndBadge({ value }: { value: boolean | null }) {
  if (value === true) {
    return (
      <Badge tone="positive">
        <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>Sampai Selesai</span>
      </Badge>
    );
  }
  if (value === false) {
    return (
      <Badge tone="warning">
        <LogOut className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span>Pulang Awal</span>
      </Badge>
    );
  }
  return (
    <Badge tone="neutral">
      <HelpCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>Belum Dikonfirmasi</span>
    </Badge>
  );
}
