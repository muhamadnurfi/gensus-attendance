import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  return createRouter({
    routeTree,
    scrollRestoration: true,
    // Avoid firing cold DB requests on link hover, but always fetch fresh PostgreSQL data on navigation
    // so cross-device updates from Panitia/Admin appear immediately (PRD 19).
    defaultPreload: false,
    defaultStaleTime: 0,
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
