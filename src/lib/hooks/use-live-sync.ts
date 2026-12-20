import { useCallback, useEffect, useRef, useState } from "react";

export interface UseLiveSyncOptions {
  /** Whether background auto-sync is enabled for the current view. */
  enabled?: boolean;
  /** Polling interval in milliseconds when the tab is visible. Set to null to sync only on focus/visibility. */
  intervalMs: number | null;
  /** Temporarily pause background sync while a local mutation or modal is active. */
  paused?: boolean;
  /** Async function that fetches and applies fresh server data. */
  onSync: () => Promise<void>;
}

/**
 * Lightweight, visibility-aware cross-device synchronization hook (PRD Section 19).
 * - Never polls hidden background tabs (protects Neon CU-hours and mobile battery).
 * - Immediately refreshes when switching back to the tab (`focus` / `visibilitychange`).
 * - Prevents overlapping requests and respects active local mutations via `paused`.
 */
export function useLiveSync({
  enabled = true,
  intervalMs,
  paused = false,
  onSync,
}: UseLiveSyncOptions) {
  const onSyncRef = useRef(onSync);
  onSyncRef.current = onSync;

  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const inFlightRef = useRef(false);
  const [isSyncing, setIsSyncing] = useState(false);

  const runSync = useCallback(async (force = false) => {
    if (inFlightRef.current) return;
    if (!force && pausedRef.current) return;
    if (!force && typeof document !== "undefined" && document.visibilityState !== "visible") {
      return;
    }

    inFlightRef.current = true;
    setIsSyncing(true);
    try {
      await onSyncRef.current();
    } catch {
      // Silent background retry on next tick; user-triggered actions handle explicit errors.
    } finally {
      inFlightRef.current = false;
      setIsSyncing(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;

    function handleVisibilityOrFocus() {
      if (document.visibilityState === "visible") {
        void runSync(false);
      }
    }

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    let timer: ReturnType<typeof setInterval> | null = null;
    if (intervalMs && intervalMs > 0) {
      timer = setInterval(() => {
        void runSync(false);
      }, intervalMs);
    }

    return () => {
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      if (timer) {
        clearInterval(timer);
      }
    };
  }, [enabled, intervalMs, runSync]);

  return {
    isSyncing,
    syncNow: () => runSync(true),
  };
}
