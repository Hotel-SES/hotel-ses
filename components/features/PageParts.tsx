"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { cn } from "@/lib/utils";
import type { Tone } from "@/lib/rooms";

/*
 * What every page is made of, after « Gouvernance »: a summary line, tabs, a search with
 * its filters, big cards for what needs doing, then simple lines for the rest.
 */

/** The first line of a page: where things stand, and the page's action on the right. */
export function SummaryLine({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex min-h-10 items-center justify-between gap-3">
      <p className="min-w-0 text-sm text-fg-muted">{children}</p>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}

/** A titled part of a page, « Ouvertes (7) », with its action on the right. */
export function Section({ title, count, action, className, children }: { title: string; count?: number; action?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className={cn("min-w-0", className)}>
      <div className="mb-2 flex min-h-8 items-center justify-between gap-3">
        <h2 className="min-w-0 text-base font-semibold tracking-tight">
          {title} {count !== undefined && <span className="font-normal text-fg-muted tabular-nums">({count})</span>}
        </h2>
        {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
      </div>
      {children}
    </section>
  );
}

/** Cards side by side: one column on a phone, up to three on a computer. */
export function CardGrid({ className, children }: { className?: string; children: ReactNode }) {
  return <ul className={cn("grid gap-3 sm:grid-cols-2 xl:grid-cols-3", className)}>{children}</ul>;
}

/** A card: a tap opens the rest; `footer` holds its one button. */
export function Card({ label, onClick, pressed, footer, className, children }: { label?: string; onClick?: () => void; /** Ticked or not, while selecting. */ pressed?: boolean; footer?: ReactNode; className?: string; children: ReactNode }) {
  const body = cn("flex flex-1 flex-col rounded-xl px-4 pb-3 pt-3.5 text-left", className);
  return (
    <li className={cn("flex min-w-0 flex-col rounded-xl border bg-surface shadow-card", pressed ? "border-brand ring-1 ring-brand" : "border-border")}>
      {onClick ? (
        <button type="button" onClick={onClick} aria-label={label} aria-pressed={pressed} className={cn(body, "focus-ring transition-colors hover:bg-surface-hover")}>
          {children}
        </button>
      ) : (
        <div className={body}>{children}</div>
      )}
      {footer && <div className="px-3 pb-3">{footer}</div>}
    </li>
  );
}

/** A person's card or line: avatar, name, what they do, and a badge. */
export function PersonRow({ avatar, name, detail, trailing }: { avatar: ReactNode; name: ReactNode; detail?: ReactNode; trailing?: ReactNode }) {
  return (
    <span className="flex w-full min-w-0 items-center gap-3">
      {avatar}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-fg">{name}</span>
        {detail && <span className="block truncate text-sm text-fg-muted">{detail}</span>}
      </span>
      {trailing}
    </span>
  );
}

/** Simple lines, one under the other. */
export function Lines({ children, className }: { children: ReactNode; className?: string }) {
  return <ul className={cn("divide-y divide-border border-b border-border", className)}>{children}</ul>;
}

/** One line: a title, a detail under it, something on the right; it opens when it has `onClick` or `href`. */
export function Line({
  lead,
  title,
  detail,
  trailing,
  onClick,
  href,
  chevron = false,
  expanded,
  action,
  label,
}: {
  lead?: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  trailing?: ReactNode;
  onClick?: () => void;
  href?: string;
  /** Shows › at the end: the line leads somewhere. */
  chevron?: boolean;
  /** Open or closed, for a line that unfolds what is under it: its › turns down. */
  expanded?: boolean;
  /** A button at the end, apart from the line's own tap. */
  action?: ReactNode;
  label?: string;
}) {
  const body = (
    <>
      {lead}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-fg">{title}</span>
        {detail && <span className="block text-sm text-fg-muted">{detail}</span>}
      </span>
      {trailing}
      {(chevron || expanded !== undefined) && <ChevronRight className={cn("size-4 shrink-0 text-fg-muted transition-transform", expanded && "rotate-90")} aria-hidden />}
    </>
  );
  const row = "flex min-h-14 w-full min-w-0 items-center gap-3 px-1 py-2.5 text-left";
  const active = "focus-ring rounded-lg transition-colors hover:bg-surface-hover";
  return (
    <li className={action ? "flex items-center gap-2" : undefined}>
      {href ? (
        <Link href={href} aria-label={label} className={cn(row, active)}>
          {body}
        </Link>
      ) : onClick ? (
        <button type="button" onClick={onClick} aria-label={label} aria-expanded={expanded} className={cn(row, active)}>
          {body}
        </button>
      ) : (
        <div className={row}>{body}</div>
      )}
      {action && <span className="shrink-0">{action}</span>}
    </li>
  );
}

const FIGURE_TONE: Record<Tone, string> = { neutral: "text-fg", info: "text-fg", special: "text-special", success: "text-success", warning: "text-warning", danger: "text-danger" };

/** Four numbers in a row, two by two on a phone. */
export function Figures({ children }: { children: ReactNode }) {
  return <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">{children}</ul>;
}

/** One number and what it counts; with `href`, it opens the list behind it. */
export function Figure({ value, label, hint, tone = "neutral", href }: { value: ReactNode; label: string; hint?: ReactNode; tone?: Tone; href?: string }) {
  const body = (
    <>
      <span className={cn("block text-3xl font-semibold leading-none tabular-nums tracking-tight", FIGURE_TONE[tone])}>{value}</span>
      <span className="mt-1.5 block text-sm text-fg-muted">{label}</span>
      {hint && <span className="mt-0.5 block text-xs text-fg-muted">{hint}</span>}
    </>
  );
  const box = "block h-full rounded-xl border border-border bg-surface px-4 py-3.5 shadow-card";
  return (
    <li>
      {href ? (
        <Link href={href} className={cn(box, "focus-ring transition-colors hover:border-border-hover hover:bg-surface-hover")}>
          {body}
        </Link>
      ) : (
        <div className={box}>{body}</div>
      )}
    </li>
  );
}

/** « ‹ 21 – 27 décembre › », then « Aujourd’hui » when the period shown is another one. */
export function PeriodNav({ title, onStep, onToday }: { title: string; onStep: (direction: 1 | -1) => void; /** Given away from today. */ onToday?: () => void }) {
  return (
    <div className="flex min-w-0 items-center gap-0.5">
      <Button variant="ghost" size="touch" onClick={() => onStep(-1)} aria-label="Période précédente" className="-ml-2 px-1.5">
        <ChevronLeft className="size-5" aria-hidden />
      </Button>
      <h2 className="min-w-0 truncate text-base font-semibold tracking-tight first-letter:uppercase" aria-live="polite">
        {title}
      </h2>
      <Button variant="ghost" size="touch" onClick={() => onStep(1)} aria-label="Période suivante" className="px-1.5">
        <ChevronRight className="size-5" aria-hidden />
      </Button>
      {onToday && (
        <Button variant="ghost" size="touch" onClick={onToday} className="px-2">
          <span className="max-sm:sr-only">Aujourd’hui</span>
          <span className="sm:hidden" aria-hidden>
            Auj.
          </span>
        </Button>
      )}
    </div>
  );
}

/** « Afficher plus », under a list shown page by page. */
export function ShowMore({ left, onClick }: { left: number; onClick: () => void }) {
  if (left <= 0) return null;
  return (
    <Button variant="outline" size="lg" className="mt-3 w-full justify-center" onClick={onClick}>
      Afficher plus
    </Button>
  );
}

/** The way back from a page's detail, « ‹ Analyses ». */
export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <ButtonLink href={href} variant="ghost" size="touch" className="-ml-2 self-start px-2" leftIcon={<ChevronLeft className="size-4" aria-hidden />}>
      {children}
    </ButtonLink>
  );
}

/** A row of an OriginDropdown menu. `checked` makes it a tick to turn on and off. */
export function MenuItem({ icon, checked, onClick, children }: { icon?: ReactNode; checked?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role={checked === undefined ? "menuitem" : "menuitemcheckbox"}
      aria-checked={checked}
      onClick={onClick}
      className="focus-ring flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium transition-colors hover:bg-surface-hover"
    >
      {icon}
      <span className={cn("flex-1 whitespace-nowrap", checked === false && "text-fg-muted")}>{children}</span>
      {checked && <Check className="size-4" aria-hidden />}
    </button>
  );
}

/** Archived items, folded under their list, each with « Rétablir ». */
export function Archived<T>({ items, name, id, pending, onRestore }: { items: readonly T[]; name: (item: T) => string; id: (item: T) => string | number; pending: boolean; onRestore: (item: T) => void }) {
  if (!items.length) return null;
  return (
    <details className="px-1 py-2.5">
      <summary className="focus-ring cursor-pointer rounded text-sm text-fg-muted">Archivés ({items.length})</summary>
      <ul className="mt-1">
        {items.map((item) => (
          <li key={id(item)} className="flex min-h-11 items-center gap-2">
            <span className="min-w-0 flex-1 text-sm text-fg-muted">{name(item)}</span>
            <Button size="touch" variant="ghost" disabled={pending} onClick={() => onRestore(item)}>
              Rétablir
            </Button>
          </li>
        ))}
      </ul>
    </details>
  );
}
