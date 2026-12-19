import { createServerFn } from "@tanstack/react-start";
import { runWithAuthorizedDb } from "@/lib/auth/authorized-db.server";
import {
  getClosingRollCall,
  recordQrAttendance,
  updateAttendanceStatus,
  updateStayedUntilEnd,
} from "@/modules/attendance/server";
import type {
  AttendanceMutationResult,
  ClosingRollCallResult,
  RecordQrAttendanceInput,
  UpdateAttendanceStatusInput,
  UpdateStayedUntilEndInput,
} from "@/modules/attendance/types";
import { type ActionResult, toActionResult } from "./action-result";

export const recordQrAttendanceFn = createServerFn({ method: "POST" })
  .validator((input: RecordQrAttendanceInput) => input)
  .handler(async ({ data }): Promise<ActionResult<AttendanceMutationResult>> => {
    return toActionResult(() =>
      runWithAuthorizedDb("attendance:write:ongoing", ({ db, actor }) =>
        recordQrAttendance(db, actor, data),
      ),
    );
  });

export const updateAttendanceStatusFn = createServerFn({ method: "POST" })
  .validator((input: UpdateAttendanceStatusInput) => input)
  .handler(async ({ data }): Promise<ActionResult<AttendanceMutationResult>> => {
    return toActionResult(() =>
      runWithAuthorizedDb("attendance:read", ({ db, actor }) =>
        updateAttendanceStatus(db, actor, data),
      ),
    );
  });

export const updateStayedUntilEndFn = createServerFn({ method: "POST" })
  .validator((input: UpdateStayedUntilEndInput) => input)
  .handler(async ({ data }): Promise<ActionResult<AttendanceMutationResult>> => {
    return toActionResult(() =>
      runWithAuthorizedDb("attendance:read", ({ db, actor }) =>
        updateStayedUntilEnd(db, actor, data),
      ),
    );
  });

export const getClosingRollCallFn = createServerFn({ method: "GET" })
  .validator((sessionId: string) => sessionId)
  .handler(async ({ data: sessionId }): Promise<ClosingRollCallResult> => {
    return runWithAuthorizedDb("attendance:read", ({ db, actor }) =>
      getClosingRollCall(db, actor, sessionId),
    );
  });
