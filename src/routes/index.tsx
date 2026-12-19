import { createFileRoute, redirect } from "@tanstack/react-router";
import { getCurrentActorFn } from "@/lib/auth/session.functions";

export const Route = createFileRoute("/")({
  beforeLoad: async () => {
    const actor = await getCurrentActorFn();
    throw redirect({ to: actor ? "/dashboard" : "/login" });
  },
  component: () => null,
});
