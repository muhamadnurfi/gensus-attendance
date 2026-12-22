import { createServerFn } from "@tanstack/react-start";
import { runWithAuthorizedDb } from "@/lib/auth/authorized-db.server";
import type { ParticipantStatus } from "@/lib/db/schema";
import {
  createParticipant,
  deleteParticipant,
  getParticipantDetail,
  getParticipantProfilePageData,
  listParticipants,
  regenerateParticipantQrToken,
  resolveDefaultParticipantId,
  setParticipantStatus,
  updateParticipant,
} from "@/modules/participants/server";
import type {
  CreateParticipantInput,
  ParticipantDetailResult,
  ParticipantListFilters,
  ParticipantListResult,
  ParticipantProfilePageData,
  ParticipantRecord,
  UpdateParticipantInput,
} from "@/modules/participants/types";
import { type ActionResult, toActionResult } from "./action-result";

export const listParticipantsFn = createServerFn({ method: "GET" })
  .validator((input: ParticipantListFilters | undefined) => input)
  .handler(async ({ data }): Promise<ParticipantListResult> => {
    return runWithAuthorizedDb("participant:read", ({ db, actor }) =>
      listParticipants(db, actor, data),
    );
  });

export const getParticipantDetailFn = createServerFn({ method: "GET" })
  .validator((id: string) => id)
  .handler(async ({ data: id }): Promise<ParticipantDetailResult> => {
    return runWithAuthorizedDb("participant:read", ({ db, actor }) =>
      getParticipantDetail(db, actor, id),
    );
  });

export const getParticipantProfilePageDataFn = createServerFn({ method: "GET" })
  .validator((id: string) => id)
  .handler(async ({ data: id }): Promise<ParticipantProfilePageData> => {
    return runWithAuthorizedDb("participant:read", ({ db, actor }) =>
      getParticipantProfilePageData(db, actor, id),
    );
  });

export const resolveDefaultParticipantIdFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<string | null> => {
    return runWithAuthorizedDb("participant:read", ({ db, actor }) =>
      resolveDefaultParticipantId(db, actor),
    );
  },
);

export const createParticipantFn = createServerFn({ method: "POST" })
  .validator((input: CreateParticipantInput) => input)
  .handler(async ({ data }): Promise<ActionResult<ParticipantRecord>> => {
    return toActionResult(() =>
      runWithAuthorizedDb("participant:manage", ({ db, actor }) =>
        createParticipant(db, actor, data),
      ),
    );
  });

export const updateParticipantFn = createServerFn({ method: "POST" })
  .validator((input: { id: string; data: UpdateParticipantInput }) => input)
  .handler(async ({ data }): Promise<ActionResult<ParticipantRecord>> => {
    return toActionResult(() =>
      runWithAuthorizedDb("participant:manage", ({ db, actor }) =>
        updateParticipant(db, actor, data.id, data.data),
      ),
    );
  });

export const setParticipantStatusFn = createServerFn({ method: "POST" })
  .validator((input: { id: string; status: ParticipantStatus }) => input)
  .handler(async ({ data }): Promise<ActionResult<ParticipantRecord>> => {
    return toActionResult(() =>
      runWithAuthorizedDb("participant:manage", ({ db, actor }) =>
        setParticipantStatus(db, actor, data.id, data.status),
      ),
    );
  });

export const regenerateParticipantQrFn = createServerFn({ method: "POST" })
  .validator((id: string) => id)
  .handler(async ({ data: id }): Promise<ActionResult<ParticipantRecord>> => {
    return toActionResult(() =>
      runWithAuthorizedDb("participant:qr:manage", ({ db, actor }) =>
        regenerateParticipantQrToken(db, actor, id),
      ),
    );
  });

export const deleteParticipantFn = createServerFn({ method: "POST" })
  .validator((id: string) => id)
  .handler(async ({ data: id }): Promise<ActionResult<{ id: string }>> => {
    return toActionResult(() =>
      runWithAuthorizedDb("participant:manage", ({ db, actor }) =>
        deleteParticipant(db, actor, id),
      ),
    );
  });
