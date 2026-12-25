"use client";

import type { ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";

/**
 * What to do with the items ticked in a list, floating at the bottom of the screen
 * (after the easyui selection basket): above the phone's tab bar and left of the +
 * button, centred on a computer. It rises when something is ticked and leaves when
 * nothing is, so it stays in reach however long the list.
 */
export function SelectionBar({
  count,
  noun,
  onClear,
  label = "Sélection",
  clearLabel = "Effacer la sélection",
  note,
  children,
}: {
  count: number;
  noun: [string, string];
  onClear: () => void;
  label?: string;
  clearLabel?: string;
  /** A sentence under the count. */
  note?: string;
  children: ReactNode;
}) {
  const reduce = useReducedMotion();
  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.div
          key="selection"
          role="region"
          data-selection-bar=""
          aria-label={label}
          initial={{ opacity: 0, y: reduce ? 0 : 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: reduce ? 0 : 24, transition: { duration: 0.15 } }}
          transition={reduce ? { duration: 0 } : { type: "spring", duration: 0.45, bounce: 0.1 }}
          className="fixed bottom-[calc(5rem+var(--safe-bottom)+0.5rem)] left-4 right-[5.5rem] z-30 grid gap-1.5 rounded-2xl border border-border bg-surface-raised p-2 shadow-float md:bottom-6 md:left-1/2 md:right-auto md:flex md:max-w-[calc(100vw-22rem)] md:-translate-x-1/2 md:items-center md:gap-2 md:pl-4"
        >
          {/* phone: the count and « effacer » on one line, the actions under them; computer: one line */}
          <div className="flex items-center gap-2 pl-2 md:contents">
            <p className="mr-auto text-sm font-medium text-fg" aria-live="polite">
              <span className="whitespace-nowrap">
                {count} {count > 1 ? noun[1] : noun[0]}
              </span>
              {note && <span className="block text-xs font-normal text-fg-muted">{note}</span>}
            </p>
            <button
              type="button"
              onClick={onClear}
              aria-label={clearLabel}
              title={clearLabel}
              className="focus-ring grid size-9 shrink-0 place-items-center rounded-xl text-fg-muted hover:bg-surface-hover hover:text-fg md:order-last"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 [&>*]:flex-1 md:[&>*]:flex-none">{children}</div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
