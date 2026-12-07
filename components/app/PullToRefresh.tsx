"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, Loader2 } from "lucide-react";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { cn } from "@/lib/utils";

/** Pulled this far (px, after resistance), letting go reloads the page's data. */
const TRIGGER = 72;
const MAX = 110;
/** Resistance: the indicator moves less than the finger, more so as it goes. */
const resist = (dy: number) => MAX * (1 - Math.exp(-dy / (MAX * 1.6)));

/** Whether something between the touch and the page is scrolled (a list, a sheet): its own scroll comes first. */
function insideScrolled(target: EventTarget | null): boolean {
  for (let el = target instanceof Element ? target : null; el && el !== document.body; el = el.parentElement) {
    if (el.closest("[role=dialog]")) return true;
    if (el.scrollTop > 0) return true;
  }
  return false;
}

/**
 * Pull down from the top to reload the page's data, in the installed app only: a
 * phone's browser already does it, but the app opened from the home screen has no
 * address bar and no gesture of its own (iOS), or has it turned off (Android).
 * Reloads with the router (the server's data, the page stays), not the whole app.
 */
export function PullToRefresh() {
  const standalone = useMediaQuery("(display-mode: standalone)");
  const touch = useMediaQuery("(pointer: coarse)");
  const router = useRouter();
  const [pull, setPull] = useState(0);
  const [refreshing, startRefresh] = useTransition();
  const start = useRef<{ y: number; x: number } | null>(null);
  const distance = useRef(0);

  useEffect(() => {
    if (!standalone || !touch) return;
    const onStart = (e: TouchEvent) => {
      start.current = window.scrollY <= 0 && e.touches.length === 1 && !insideScrolled(e.target) ? { y: e.touches[0].clientY, x: e.touches[0].clientX } : null;
    };
    const onMove = (e: TouchEvent) => {
      if (!start.current) return;
      const dy = e.touches[0].clientY - start.current.y;
      const dx = Math.abs(e.touches[0].clientX - start.current.x);
      // a sideways swipe, or going up: not a pull
      if (dy <= 0 || dx > dy) {
        if (distance.current) setPull((distance.current = 0));
        if (dy < 0 || dx > 12) start.current = null;
        return;
      }
      distance.current = resist(dy);
      setPull(distance.current);
    };
    const onEnd = () => {
      if (start.current && distance.current >= TRIGGER) startRefresh(() => router.refresh());
      start.current = null;
      setPull((distance.current = 0));
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, [standalone, touch, router]);

  if (!standalone || !touch) return null;
  const shown = refreshing ? TRIGGER * 0.8 : pull;
  const ready = pull >= TRIGGER;
  return (
    <div
      aria-hidden={!refreshing}
      className="pointer-events-none fixed inset-x-0 top-[calc(var(--safe-top)+3.5rem)] z-40 flex justify-center"
      style={{ transform: `translateY(${shown - 48}px)`, opacity: Math.min(1, shown / TRIGGER), transition: pull ? "none" : "transform 200ms, opacity 200ms" }}
    >
      <span className="grid size-10 place-items-center rounded-full border border-border bg-surface-raised text-fg shadow-float">
        {refreshing ? (
          <Loader2 className="size-5 animate-spin" aria-label="Actualisation…" />
        ) : (
          <ArrowDown className={cn("size-5 transition-transform", ready && "rotate-180")} />
        )}
      </span>
    </div>
  );
}
