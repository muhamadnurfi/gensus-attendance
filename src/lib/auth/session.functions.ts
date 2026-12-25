import { createServerFn } from "@tanstack/react-start";
import { type ActionResult, toActionResult } from "@/lib/server/action-result";
import type { AuthenticatedActor } from "@/modules/auth-access/permissions";
import { type ChangeOwnPasswordInput, changeOwnPassword } from "@/modules/auth-access/server";
import { getCurrentActorFromRequest, runWithAuthorizedDb } from "./authorized-db.server";

/**
 * RPC server function safe to call from route `beforeLoad` guards.
 * TanStack Start strips server-only imports from the browser bundle automatically.
 */
export const getCurrentActorFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<AuthenticatedActor | null> => {
    return getCurrentActorFromRequest();
  },
);

/**
 * Server function allowed while `mustChangePassword === true` so users completing
 * a mandatory password reset can replace their temporary password securely.
 */
export const changeOwnPasswordFn = createServerFn({ method: "POST" })
  .validator((input: ChangeOwnPasswordInput) => input)
  .handler(async ({ data }): Promise<ActionResult<AuthenticatedActor>> => {
    return toActionResult(() =>
      runWithAuthorizedDb(undefined, ({ db, actor }) => changeOwnPassword(db, actor, data), {
        allowPasswordResetPending: true,
      }),
    );
  });
