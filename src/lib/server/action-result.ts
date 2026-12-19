import { AppError } from "@/lib/errors";

export type ActionResult<T> = { ok: true; data: T } | { ok: false; code: string; message: string };

/**
 * Normalizes server errors for client consumption without ever leaking stack traces or DB internals (PRD 22).
 */
export async function toActionResult<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    return { ok: true, data };
  } catch (error) {
    if (error instanceof AppError) {
      return { ok: false, code: error.code, message: error.message };
    }
    console.error("[server-fn] Unexpected error:", error instanceof Error ? error.message : error);
    return {
      ok: false,
      code: "SERVER_ERROR",
      message: "Terjadi kendala pada server. Silakan coba lagi beberapa saat lagi.",
    };
  }
}
