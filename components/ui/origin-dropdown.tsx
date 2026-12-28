"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { motionTransitions } from "@/lib/motion-tokens";

export type DropdownSide = "top" | "bottom";
export type DropdownAlign = "start" | "end";

export interface OriginDropdownProps {
  trigger: (props: { open: boolean; toggle: () => void; setOpen: (open: boolean) => void; panelId: string }) => ReactNode;
  children: (props: { close: () => void }) => ReactNode;
  side?: DropdownSide;
  align?: DropdownAlign;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  panelRole?: "menu" | "region";
  panelLabel?: string;
  className?: string;
  panelClassName?: string;
}

const offset: Record<DropdownSide, number> = { top: 8, bottom: -8 };
const place: Record<DropdownSide, Record<DropdownAlign, string>> = {
  bottom: { start: "top-full left-0 mt-2 origin-top-left", end: "top-full right-0 mt-2 origin-top-right" },
  top: { start: "bottom-full left-0 mb-2 origin-bottom-left", end: "bottom-full right-0 mb-2 origin-bottom-right" },
};

export function OriginDropdown({ trigger, children, side = "bottom", align = "start", open: controlled, onOpenChange, panelRole = "menu", panelLabel, className, panelClassName }: OriginDropdownProps) {
  const [internal, setInternal] = useState(false);
  const open = controlled ?? internal;
  const rootRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  const setOpen = useCallback(
    (next: boolean) => {
      if (controlled === undefined) setInternal(next);
      onOpenChange?.(next);
    },
    [controlled, onOpenChange]
  );
  const toggle = useCallback(() => setOpen(!open), [open, setOpen]);
  const close = useCallback(() => setOpen(false), [setOpen]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      rootRef.current?.querySelector<HTMLElement>("[aria-controls]")?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, setOpen]);

  const y = offset[side];
  return (
    <div ref={rootRef} className={cn("relative", className)}>
      {trigger({ open, toggle, setOpen, panelId })}
      <AnimatePresence>
        {open && (
          <motion.div
            id={panelId}
            role={panelRole}
            aria-label={panelLabel}
            initial={{ opacity: 0, scale: 0.96, y }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: y * 0.4 }}
            transition={motionTransitions.springSnappy}
            className={cn("absolute z-50 min-w-[200px] rounded-xl border border-border bg-surface text-fg shadow-float", place[side][align], panelClassName)}
          >
            {children({ close })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
