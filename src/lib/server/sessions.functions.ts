import { createServerFn } from "@tanstack/react-start";
import { runWithAuthorizedDb } from "@/lib/auth/authorized-db.server";
import type { SessionStatus } from "@/lib/db/schema";
import {
  createSession,
  deleteSession,
  getSessionDetail,
  listSessions,
  transitionSessionStatus,
  updateSession,
} from "@/modules/sessions/server";
import type {
  CreateSessionInput,
  SessionDetailFilters,
  SessionDetailResult,
  SessionListFilters,
  SessionListItem,
  SessionListResult,
  UpdateSessionInput,
} from "@/modules/sessions/types";
import { type ActionResult, toActionResult } from "./action-result";

export const listSessionsFn = createServerFn({ method: "GET" })
  .validator((input: SessionListFilters | undefined) => input)
  .handler(async ({ data }): Promise<SessionListResult> => {
    return runWithAuthorizedDb("session:read", ({ db, actor }) => listSessions(db, actor, data));
  });

export const getSessionDetailFn = createServerFn({ method: "GET" })
  .validator((input: { id: string; filters?: SessionDetailFilters }) => input)
  .handler(async ({ data }): Promise<SessionDetailResult> => {
    return runWithAuthorizedDb("session:read", ({ db, actor }) =>
      getSessionDetail(db, actor, data.id, data.filters),
    );
  });

export const createSessionFn = createServerFn({ method: "POST" })
  .validator((input: CreateSessionInput) => input)
  .handler(async ({ data }): Promise<ActionResult<SessionListItem>> => {
    return toActionResult(() =>
      runWithAuthorizedDb("session:create", ({ db, actor }) => createSession(db, actor, data)),
    );
  });

export const updateSessionFn = createServerFn({ method: "POST" })
  .validator((input: { id: string; data: UpdateSessionInput }) => input)
  .handler(async ({ data }): Promise<ActionResult<SessionListItem>> => {
    return toActionResult(() =>
      runWithAuthorizedDb("session:cancel", ({ db, actor }) =>
        updateSession(db, actor, data.id, data.data),
      ),
    );
  });

export const transitionSessionStatusFn = createServerFn({ method: "POST" })
  .validator((input: { id: string; nextStatus: SessionStatus }) => input)
  .handler(async ({ data }): Promise<ActionResult<SessionListItem>> => {
    return toActionResult(() =>
      runWithAuthorizedDb(undefined, ({ db, actor }) =>
        transitionSessionStatus(db, actor, data.id, data.nextStatus),
      ),
    );
  });

export const deleteSessionFn = createServerFn({ method: "POST" })
  .validator((id: string) => id)
  .handler(async ({ data: id }): Promise<ActionResult<{ id: string }>> => {
    return toActionResult(() =>
      runWithAuthorizedDb("session:delete", ({ db, actor }) => deleteSession(db, actor, id)),
    );
  });
