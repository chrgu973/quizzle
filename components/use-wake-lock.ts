"use client";

import { useEffect } from "react";

/**
 * Keeps the screen from turning off while the component is shown, with the
 * Screen Wake Lock API. The browser drops the lock when the page is hidden,
 * so it is asked for again each time the page becomes visible.
 *
 * Does nothing in browsers without the API, or where it is not allowed (it
 * needs https, and some phones refuse it on low battery).
 */
export function useWakeLock(): void {
  useEffect(() => {
    if (!("wakeLock" in navigator)) return;
    let active = true;
    let lock: WakeLockSentinel | null = null;
    let requesting = false;

    async function request() {
      const held = lock !== null && !lock.released;
      if (document.visibilityState !== "visible" || held || requesting) return;
      requesting = true;
      try {
        const granted = await navigator.wakeLock.request("screen");
        if (active) lock = granted;
        else void granted.release();
      } catch {
        // Not allowed right now. The screen may turn off; the game still works.
      } finally {
        requesting = false;
      }
    }

    void request();
    document.addEventListener("visibilitychange", request);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", request);
      void lock?.release();
    };
  }, []);
}
