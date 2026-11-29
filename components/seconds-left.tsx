"use client";

import { useEffect, useState } from "react";

/**
 * Counts down whole seconds, starting when it first appears on screen. It
 * stands still while `paused` is true. Give it a new React key to start it
 * again.
 */
export function SecondsLeft({
  seconds,
  paused = false,
  className = "",
}: {
  seconds: number;
  paused?: boolean;
  className?: string;
}) {
  // Time that has run so far, not counting pauses.
  const [usedMs, setUsedMs] = useState(0);

  useEffect(() => {
    if (paused) return;
    let last = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      // Measure here, not inside the setUsedMs callback: React may run that
      // callback later, when `last` has already moved on, and the timer
      // would then lose time.
      const delta = now - last;
      last = now;
      setUsedMs((used) => used + delta);
    }, 100);
    return () => clearInterval(timer);
  }, [paused]);

  const left = Math.max(0, Math.ceil(seconds - usedMs / 1000));
  return <span className={`tabular-nums ${className}`}>{left}</span>;
}
