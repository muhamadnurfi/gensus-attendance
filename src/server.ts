import {
  createServerEntry,
  createStartHandler,
  defaultStreamHandler,
} from "@tanstack/react-start/server";
import { applySecurityHeaders } from "./lib/security/headers";

const startFetch = createStartHandler(defaultStreamHandler);

/**
 * Custom TanStack Start server entrypoint (100% Web Standard Fetch API).
 * Runs identically on Cloudflare Workers and Node.js runtimes.
 */
export default createServerEntry({
  async fetch(request, opts) {
    const response = await startFetch(request, opts);
    return applySecurityHeaders(response, request.url);
  },
});
