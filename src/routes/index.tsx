import { createFileRoute, redirect } from "@tanstack/react-router";
import { getCurrentActorFn } from "@/lib/auth/session.functions";

export const Route = createFileRoute("/")({
  beforeLoad: async () => {
    const actor = await getCurrentActorFn();
    if (!actor) {
      throw redirect({ to: "/login" });
    }
    throw redirect({ to: actor.mustChangePassword ? "/change-password" : "/dashboard" });
  },
  component: () => null,
});
