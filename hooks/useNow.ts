"use client";

import { useEffect, useState } from "react";

/** The time now, ticking every `everyMs` (30 s by default): for what changes with the clock. */
export function useNow(everyMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}
