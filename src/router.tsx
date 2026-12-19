import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  return createRouter({
    routeTree,
    scrollRestoration: true,
    // Avoid firing cold DB requests on link hover; reuse fresh route data briefly during rapid tab switching.
    defaultPreload: false,
    defaultStaleTime: 15_000,
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
