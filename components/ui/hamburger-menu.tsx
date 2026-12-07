"use client";

/**
 * HamburgerMenu, from the easyui registry (easyui.site/components/hamburger-menu): three
 * lines that fold into a cross when open. Adapted: theme tokens and focus ring, French
 * labels, and the extra button attributes (aria-controls, data-tour) passed through.
 */
import type { ButtonHTMLAttributes } from "react";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { motionTransitions } from "@/lib/motion-tokens";

export interface HamburgerMenuProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onChange"> {
  isOpen: boolean;
  onChange: (isOpen: boolean) => void;
  /** Icon box, in pixels. */
  size?: number;
  /** What the menu is, for the label: « Ouvrir le menu » / « Fermer le menu ». */
  label?: string;
}

export function HamburgerMenu({ isOpen, onChange, size = 20, label = "menu", disabled = false, className, ...props }: HamburgerMenuProps) {
  const spacing = size * 0.28;
  const stroke = Math.max(2, size * 0.08);
  const line = { width: size, height: stroke };

  return (
    <button
      type="button"
      onClick={() => !disabled && onChange(!isOpen)}
      disabled={disabled}
      aria-expanded={isOpen}
      aria-label={isOpen ? `Fermer le ${label}` : `Ouvrir le ${label}`}
      className={cn(
        "focus-ring relative inline-grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg transition-colors disabled:cursor-not-allowed disabled:opacity-40",
        isOpen ? "bg-surface-hover text-fg" : "text-fg-muted hover:bg-surface-hover hover:text-fg",
        className
      )}
      {...props}
    >
      <span style={{ width: size, height: size }} className="pointer-events-none relative flex items-center justify-center" aria-hidden>
        <motion.span style={line} className="absolute rounded-full bg-current" animate={{ y: isOpen ? 0 : -spacing, rotate: isOpen ? 45 : 0 }} transition={motionTransitions.springSnappy} />
        <motion.span style={line} className="absolute rounded-full bg-current" animate={{ opacity: isOpen ? 0 : 1, scaleX: isOpen ? 0.3 : 1 }} transition={motionTransitions.springSnappy} />
        <motion.span style={line} className="absolute rounded-full bg-current" animate={{ y: isOpen ? 0 : spacing, rotate: isOpen ? -45 : 0 }} transition={motionTransitions.springSnappy} />
      </span>
    </button>
  );
}
