"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EDGE, TOUR_EVENT, placeCard, tourKey, tourSteps, type TourRect, type TourStep } from "@/lib/tour";
import type { Role } from "@/lib/roles";

const PAD = 6;
const CARD_W = 340;
/** The element a step points at, if it is on screen now. */
function targetOf(step: TourStep): HTMLElement | null {
  if (!step.target) return null;
  const all = [...document.querySelectorAll<HTMLElement>(`[data-tour="${step.target}"]`)];
  return all.find((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
  }) ?? null;
}

/**
 * The guided tour (after the easyui product tour): shown once to each person on
 * their first visit, and again from the search (« Visite guidée »). A spotlight
 * cut out of a dimmed screen around each part of the shell, with a card beside it.
 * Arrows or the buttons move through it, Échap or « Passer » ends it.
 */
export function ProductTour({ role, name }: { role: Role; name: string }) {
  const [steps, setSteps] = useState<TourStep[] | null>(null);
  const [index, setIndex] = useState(0);

  const start = useCallback(() => {
    // only the steps whose part is on screen (the phone's menu, the + button for some roles)
    setSteps(tourSteps(role, name).filter((s) => !s.target || targetOf(s)));
    setIndex(0);
  }, [role, name]);

  const end = useCallback(() => {
    setSteps(null);
    try {
      localStorage.setItem(tourKey(name), new Date().toISOString());
    } catch {
      // private mode: it shows again next time, nothing worse
    }
  }, [name]);

  useEffect(() => {
    let seen = true;
    try {
      seen = localStorage.getItem(tourKey(name)) !== null;
    } catch {}
    // after the page has settled, so every part is where it will stay
    const first = seen ? undefined : setTimeout(start, 900);
    window.addEventListener(TOUR_EVENT, start);
    return () => {
      clearTimeout(first);
      window.removeEventListener(TOUR_EVENT, start);
    };
  }, [name, start]);

  if (!steps || !steps.length) return null;
  return createPortal(<TourStepView steps={steps} index={index} setIndex={setIndex} end={end} />, document.body);
}

function TourStepView({ steps, index, setIndex, end }: { steps: TourStep[]; index: number; setIndex: (i: number) => void; end: () => void }) {
  const reduce = useReducedMotion();
  const id = useId();
  const card = useRef<HTMLDivElement>(null);
  const step = steps[index];
  const last = index === steps.length - 1;
  const [rect, setRect] = useState<TourRect | null>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  // the card's real height (its text differs by step and by screen width)
  const [cardHeight, setCardHeight] = useState(200);

  // where the part is, followed through scrolling and resizing
  useLayoutEffect(() => {
    const el = targetOf(step);
    el?.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        setViewport({ width: window.innerWidth, height: window.innerHeight });
        const r = el?.getBoundingClientRect();
        // the lit part, kept on screen (a part longer than the screen is cut at its edges)
        const top = r ? Math.max(r.top - PAD, 4) : 0;
        const bottom = r ? Math.min(r.bottom + PAD, window.innerHeight - 4) : 0;
        setRect(r ? { top, left: r.left - PAD, width: r.width + 2 * PAD, height: Math.max(bottom - top, 0) } : null);
      });
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [step, reduce]);

  useEffect(() => {
    card.current?.focus();
  }, [index]);

  useLayoutEffect(() => {
    const el = card.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setCardHeight(el.offsetHeight));
    observer.observe(el);
    setCardHeight(el.offsetHeight);
    return () => observer.disconnect();
  }, [index]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") end();
      else if (e.key === "ArrowRight" && !last) setIndex(index + 1);
      else if (e.key === "ArrowLeft" && index > 0) setIndex(index - 1);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [index, last, end, setIndex]);

  const width = Math.min(CARD_W, viewport.width - 2 * EDGE);
  const cardStyle = { ...placeCard(rect, { width, height: cardHeight }, viewport), width };
  const spring = reduce ? { duration: 0 } : ({ type: "spring", duration: 0.45, bounce: 0.12 } as const);

  return (
    <div className="fixed inset-0 z-[70]" aria-live="polite">
      {/* the dimmed screen, with the part cut out of it */}
      {rect ? (
        <motion.div
          aria-hidden
          className="pointer-events-none fixed rounded-xl ring-2 ring-brand"
          style={{ boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.6)" }}
          initial={false}
          animate={rect}
          transition={spring}
        />
      ) : (
        <div aria-hidden className="fixed inset-0 bg-black/60" />
      )}
      <motion.div
        key={index}
        ref={card}
        role="dialog"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-body`}
        tabIndex={-1}
        initial={{ opacity: 0, y: reduce ? 0 : 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className="fixed rounded-2xl border border-border bg-surface-raised p-4 text-fg shadow-float outline-none"
        style={cardStyle}
      >
        <div className="flex items-start gap-3">
          <h2 id={`${id}-title`} className="flex-1 text-base font-semibold tracking-tight">
            {step.title}
          </h2>
          <button type="button" onClick={end} aria-label="Fermer la visite" className="focus-ring -mr-1 -mt-1 grid size-8 place-items-center rounded-lg text-fg-muted hover:bg-surface-hover hover:text-fg">
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <p id={`${id}-body`} className="mt-1 text-sm text-fg-secondary">
          {step.body}
        </p>
        <div className="mt-4 flex items-center gap-2">
          <span className="mr-auto text-xs tabular-nums text-fg-muted" aria-label={`Étape ${index + 1} sur ${steps.length}`}>
            {index + 1} / {steps.length}
          </span>
          {!last && (
            <Button size="sm" variant="ghost" onClick={end}>
              Passer
            </Button>
          )}
          {index > 0 && (
            <Button size="sm" variant="secondary" onClick={() => setIndex(index - 1)}>
              Précédent
            </Button>
          )}
          <Button size="sm" variant="primary" onClick={() => (last ? end() : setIndex(index + 1))}>
            {last ? "Terminer" : "Suivant"}
          </Button>
        </div>
      </motion.div>
    </div>
  );
}
