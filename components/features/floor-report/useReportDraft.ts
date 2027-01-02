"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { saveFloorReportDraft } from "@/app/floor-report-actions";
import type { FloorReportContent } from "@/lib/floor-report";

const PAUSE_MS = 700;

export type DraftState = { kind: "idle" } | { kind: "saving" } | { kind: "saved"; at: string } | { kind: "failed"; problem: string };

export function useReportDraft({ day, initial, savedAt, onStale }: { day: string; initial: FloorReportContent; savedAt: string | null; onStale: (problem: string) => void }) {
  const [content, setContent] = useState(initial);
  const [state, setState] = useState<DraftState>(savedAt ? { kind: "saved", at: savedAt } : { kind: "idle" });
  const latest = useRef(initial);
  const seen = useRef(savedAt);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const running = useRef<Promise<boolean> | null>(null);

  const save = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current);
    running.current ??= (async () => {
      while (dirty.current) {
        dirty.current = false;
        setState({ kind: "saving" });
        try {
          const res = await saveFloorReportDraft(day, latest.current, seen.current);
          if (res.success) {
            seen.current = res.data.updated_at;
            setState({ kind: "saved", at: res.data.updated_at });
            continue;
          }
          if ("stale" in res) onStale(res.error);
          else dirty.current = true;
          setState({ kind: "failed", problem: res.error });
        } catch {
          dirty.current = true;
          setState({ kind: "failed", problem: "Connexion perdue." });
        }
        return false;
      }
      return true;
    })().finally(() => {
      running.current = null;
    });
    return running.current;
  }, [day, onStale]);

  const change = useCallback(
    (patch: Partial<FloorReportContent>) => {
      latest.current = { ...latest.current, ...patch };
      setContent(latest.current);
      dirty.current = true;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void save(), PAUSE_MS);
    },
    [save]
  );

  const forget = useCallback(async () => {
    clearTimeout(timer.current);
    dirty.current = false;
    await running.current;
    dirty.current = false;
  }, []);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => dirty.current && e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      if (dirty.current) void save();
    };
  }, [save]);

  return { content, state, change, save, forget, seen };
}
