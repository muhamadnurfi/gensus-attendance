import { createServerFn } from "@tanstack/react-start";
import type { AuthenticatedActor } from "@/modules/auth-access/permissions";
import { getCurrentActorFromRequest } from "./authorized-db.server";

/**
 * RPC server function safe to call from route `beforeLoad` guards.
 * TanStack Start strips server-only imports from the browser bundle automatically.
 */
export const getCurrentActorFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<AuthenticatedActor | null> => {
    return getCurrentActorFromRequest();
  },
);
