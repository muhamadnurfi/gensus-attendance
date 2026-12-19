import { createServerFn } from "@tanstack/react-start";
import { runWithAuthorizedDb } from "@/lib/auth/authorized-db.server";
import type { AccountStatus } from "@/lib/db/schema";
import {
  createCommittee,
  listCommittees,
  resetCommitteePassword,
  setCommitteeStatus,
  updateCommittee,
} from "@/modules/committees/server";
import type {
  CommitteeListFilters,
  CommitteeRecord,
  CreateCommitteeInput,
  UpdateCommitteeInput,
} from "@/modules/committees/types";
import { type ActionResult, toActionResult } from "./action-result";

export const listCommitteesFn = createServerFn({ method: "GET" })
  .validator((input: CommitteeListFilters | undefined) => input)
  .handler(async ({ data }): Promise<CommitteeRecord[]> => {
    return runWithAuthorizedDb("committee:read", ({ db, actor }) =>
      listCommittees(db, actor, data),
    );
  });

export const createCommitteeFn = createServerFn({ method: "POST" })
  .validator((input: CreateCommitteeInput) => input)
  .handler(async ({ data }): Promise<ActionResult<CommitteeRecord>> => {
    return toActionResult(() =>
      runWithAuthorizedDb("committee:manage", ({ db, actor }) => createCommittee(db, actor, data)),
    );
  });

export const updateCommitteeFn = createServerFn({ method: "POST" })
  .validator((input: { id: string; data: UpdateCommitteeInput }) => input)
  .handler(async ({ data }): Promise<ActionResult<CommitteeRecord>> => {
    return toActionResult(() =>
      runWithAuthorizedDb("committee:manage", ({ db, actor }) =>
        updateCommittee(db, actor, data.id, data.data),
      ),
    );
  });

export const setCommitteeStatusFn = createServerFn({ method: "POST" })
  .validator((input: { id: string; accountStatus: AccountStatus }) => input)
  .handler(async ({ data }): Promise<ActionResult<CommitteeRecord>> => {
    return toActionResult(() =>
      runWithAuthorizedDb("committee:manage", ({ db, actor }) =>
        setCommitteeStatus(db, actor, data.id, data.accountStatus),
      ),
    );
  });

export const resetCommitteePasswordFn = createServerFn({ method: "POST" })
  .validator((input: { id: string; newPassword: string }) => input)
  .handler(async ({ data }): Promise<ActionResult<{ id: string }>> => {
    return toActionResult(() =>
      runWithAuthorizedDb("committee:manage", ({ db, actor }) =>
        resetCommitteePassword(db, actor, data.id, data.newPassword),
      ),
    );
  });
