"use client";

/*
 * easyui SmallFloatingDock (Surajmaurya1/easyui/small-floating-dock), adapted for Hotel SES:
 * - placed by its parent (not fixed to a corner), so the call and its floating view share it
 * - items can be toggles (`pressed`, announced with aria-pressed) or a red `danger` action
 * - theme tokens instead of fixed colours, so it follows light and dark
 * - the tooltip shows on hover or keyboard focus only (touch screens skip it)
 */
import { useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import { motionTransitions } from "@/lib/motion-tokens";
import { cn } from "@/lib/utils";

export interface FloatingDockItem {
  id: string;
  icon: ReactNode;
  /** Said by screen readers and shown as the tooltip. */
  label: string;
  action: () => void;
  /** A toggle that is off (micro coupé…): drawn filled, announced as pressed. */
  pressed?: boolean;
  /** Hanging up, leaving: red, a little wider. */
  danger?: boolean;
  disabled?: boolean;
  /** Something new behind it (unread messages). */
  badge?: number;
}

const SIZES = {
  sm: { bar: "p-1 gap-1", button: "size-8 [&_svg]:size-4", danger: "w-11" },
  md: { bar: "p-1.5 gap-1.5", button: "size-11 [&_svg]:size-5", danger: "w-16" },
} as const;

export function FloatingDock({ items, size = "md", label, className }: { items: FloatingDockItem[]; size?: keyof typeof SIZES; label: string; className?: string }) {
  const [tip, setTip] = useState<string | null>(null);
  const s = SIZES[size];
  return (
    <div role="toolbar" aria-label={label} className={cn("flex items-center rounded-full border border-border bg-surface/90 shadow-lg backdrop-blur-xl", s.bar, className)} onMouseLeave={() => setTip(null)}>
      {items.map((item) => (
        <div key={item.id} className="relative flex items-center">
          <motion.button
            type="button"
            onClick={item.action}
            disabled={item.disabled}
            aria-label={item.label}
            aria-pressed={item.pressed}
            onFocus={(e) => e.currentTarget.matches(":focus-visible") && setTip(item.id)}
            onBlur={() => setTip(null)}
            onMouseEnter={() => setTip(item.id)}
            whileTap={{ scale: 0.94 }}
            transition={motionTransitions.springSnappy}
            className={cn(
              "focus-ring relative flex items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-40",
              s.button,
              item.danger
                ? cn("bg-danger-solid text-white [@media(hover:hover)]:hover:brightness-110", s.danger)
                : item.pressed
                  ? "bg-fg text-bg"
                  : "border border-border bg-surface-raised text-fg-secondary [@media(hover:hover)]:hover:bg-surface-hover [@media(hover:hover)]:hover:text-fg"
            )}
          >
            {item.icon}
            {!!item.badge && (
              <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-danger-solid px-1 text-[10px] font-semibold tabular-nums text-white ring-2 ring-surface" aria-hidden>
                {item.badge > 99 ? "99+" : item.badge}
              </span>
            )}
          </motion.button>
          {tip === item.id && (
            <motion.span
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.15 }}
              className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 -translate-x-1/2 whitespace-nowrap rounded-md border border-border bg-surface-raised px-2 py-1 text-xs font-medium text-fg shadow-md [@media(hover:none)]:hidden"
              aria-hidden
            >
              {item.label}
            </motion.span>
          )}
        </div>
      ))}
    </div>
  );
}
