import { Badge } from "@/components/ui/badge";
import type {
  AccountStatus,
  AttendanceStatus,
  ParticipantStatus,
  SessionStatus,
} from "@/lib/db/schema";

const SESSION_STATUS_META: Record<
  SessionStatus,
  { label: string; tone: "info" | "positive" | "neutral" | "danger" }
> = {
  scheduled: { label: "Terjadwal", tone: "info" },
  ongoing: { label: "Berlangsung", tone: "positive" },
  completed: { label: "Selesai", tone: "neutral" },
  cancelled: { label: "Dibatalkan", tone: "danger" },
};

const ATTENDANCE_STATUS_META: Record<
  AttendanceStatus,
  { label: string; tone: "positive" | "warning" | "info" | "danger" }
> = {
  present: { label: "Present", tone: "positive" },
  sick: { label: "Sick", tone: "warning" },
  excused: { label: "Excused", tone: "info" },
  absent: { label: "Absent", tone: "danger" },
};

export function SessionStatusBadge({ status }: { status: SessionStatus }) {
  const meta = SESSION_STATUS_META[status];
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

export function AttendanceStatusBadge({ status }: { status: AttendanceStatus }) {
  const meta = ATTENDANCE_STATUS_META[status];
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

export function ActiveStatusBadge({ status }: { status: ParticipantStatus | AccountStatus }) {
  return status === "active" ? (
    <Badge tone="positive">Aktif</Badge>
  ) : (
    <Badge tone="neutral">Nonaktif</Badge>
  );
}

export function StayedUntilEndBadge({ value }: { value: boolean | null }) {
  if (value === true) {
    return <Badge tone="positive">Sampai Selesai</Badge>;
  }
  if (value === false) {
    return <Badge tone="warning">Pulang Awal</Badge>;
  }
  return <Badge tone="neutral">Belum Dikonfirmasi</Badge>;
}
