"use client";

import { useEffect, useState } from "react";

/**
 * Counts down whole seconds, starting when it first appears on screen.
 * Give it a new React key to start it again.
 */
export function SecondsLeft({
  seconds,
  className = "",
}: {
  seconds: number;
  className?: string;
}) {
  const [startedAt] = useState(() => Date.now());
  const [now, setNow] = useState(startedAt);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, []);

  const left = Math.max(0, Math.ceil(seconds - (now - startedAt) / 1000));
  return <span className={`tabular-nums ${className}`}>{left}</span>;
}
