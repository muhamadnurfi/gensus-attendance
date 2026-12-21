import type { AttendanceStatus, ParticipantStatus, SessionStatus } from "@/lib/db/schema";

export interface DashboardSessionSnapshot {
  id: string;
  sessionName: string;
  sessionDate: string;
  startTime: string | null;
  endTime: string | null;
  status: SessionStatus;
  totalParticipants: number;
  present: number;
  sick: number;
  excused: number;
  absent: number;
  attendanceRate: number | null;
}

export interface RecentAttendanceActivity {
  attendanceId: string;
  sessionId: string;
  sessionName: string;
  participantId: string;
  participantName: string;
  attendanceStatus: AttendanceStatus;
  stayedUntilEnd: boolean | null;
  recordedAt: string;
}

export interface MonthlyAttendancePoint {
  monthKey: string; // YYYY-MM
  label: string;
  completedSessions: number;
  present: number;
  totalRecords: number;
  attendanceRate: number | null;
}

export interface AdminDashboardData {
  totals: {
    participants: number;
    activeParticipants: number;
    committees: number;
    sessions: number;
  };
  currentPeriod: {
    monthLabel: string;
    completedSessions: number;
    present: number;
    sick: number;
    excused: number;
    absent: number;
    attendanceRate: number | null;
  };
  ongoingSession: DashboardSessionSnapshot | null;
  latestCompletedSession: DashboardSessionSnapshot | null;
  nextScheduledSession: DashboardSessionSnapshot | null;
  recentActivity: RecentAttendanceActivity[];
  monthlyChart: MonthlyAttendancePoint[];
}

export interface PanitiaDashboardData {
  activeSession: DashboardSessionSnapshot | null;
  upcomingSession: DashboardSessionSnapshot | null;
  recentActivity: RecentAttendanceActivity[];
}

/* --- Stage 6: Session History (PRD Section 14) --- */

export interface SessionHistoryFilters {
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  sort?: "newest" | "oldest";
  page?: number;
  pageSize?: number;
}

export interface SessionHistoryItem {
  id: string;
  sessionName: string;
  sessionDate: string;
  startTime: string | null;
  endTime: string | null;
  totalParticipants: number;
  present: number;
  sick: number;
  excused: number;
  absent: number;
  stayedTrue: number;
  stayedFalse: number;
  attendanceRate: number | null;
}

export interface SessionHistoryResult {
  items: SessionHistoryItem[];
  total: number;
  page: number;
  pageSize: number;
}

/* --- Stage 6: Monthly Recap & Attendance Rate (PRD Section 15) --- */

export interface MonthlyRecapFilters {
  month: number; // 1..12
  year: number;
  participantSearch?: string;
  group?: string;
  village?: string;
  attendanceStatus?: AttendanceStatus;
}

export interface MonthlyRecapSessionColumn {
  id: string;
  sessionName: string;
  sessionDate: string;
  startTime: string | null;
  endTime: string | null;
}

export interface MonthlyRecapCell {
  sessionId: string;
  attendanceStatus: AttendanceStatus | null;
  stayedUntilEnd: boolean | null;
}

export interface MonthlyRecapRow {
  participantUuid: string;
  participantId: string;
  fullName: string;
  group: string | null;
  village: string;
  participantStatus: ParticipantStatus;
  cells: MonthlyRecapCell[];
  totalPresent: number;
  totalSick: number;
  totalExcused: number;
  totalAbsent: number;
  totalSessions: number;
  stayedUntilEndCount: number;
  attendanceRate: number | null;
}

export interface MonthlyRecapResult {
  month: number;
  year: number;
  periodLabel: string;
  sessions: MonthlyRecapSessionColumn[];
  rows: MonthlyRecapRow[];
  summary: {
    completedSessionsCount: number;
    participantsCount: number;
    totalPresent: number;
    totalSick: number;
    totalExcused: number;
    totalAbsent: number;
    overallAttendanceRate: number | null;
  };
  filterOptions: {
    groups: string[];
    villages: string[];
  };
}
