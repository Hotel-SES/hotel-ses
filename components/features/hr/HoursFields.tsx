"use client";

import { TextInput } from "@/components/features/Forms";
import { formatDuration, shiftMinutes } from "@/lib/hours";
import { cn } from "@/lib/utils";

/** The three usual shifts, as shortcuts that fill both times. */
const SHORTCUTS = [
  { label: "Matin", start: "07:00", end: "15:00" },
  { label: "Soir", start: "15:00", end: "23:00" },
  { label: "Nuit", start: "23:00", end: "07:00" },
];

/**
 * A start and an end time, with shortcuts for the usual shifts and the resulting
 * length written under them (a night shift is counted past midnight).
 */
export function HoursFields({
  id,
  start,
  end,
  onChange,
  disabled = false,
  shortcuts = true,
}: {
  id: string;
  start: string;
  end: string;
  onChange: (start: string, end: string) => void;
  disabled?: boolean;
  shortcuts?: boolean;
}) {
  const minutes = shiftMinutes(start, end);
  const overnight = minutes !== null && end < start;
  return (
    <div className={cn("flex flex-col gap-2", disabled && "opacity-50")}>
      {shortcuts && (
        <div className="flex flex-wrap gap-1.5">
          {SHORTCUTS.map((s) => (
            <button
              key={s.label}
              type="button"
              disabled={disabled}
              onClick={() => onChange(s.start, s.end)}
              className={cn(
                "focus-ring min-h-9 rounded-full border px-3 text-sm transition-colors",
                start === s.start && end === s.end ? "border-brand bg-brand-subtle text-fg" : "border-border text-fg-secondary hover:bg-surface-hover"
              )}
            >
              {s.label} <span className="text-fg-muted">{s.start} – {s.end}</span>
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <label htmlFor={`${id}-start`} className="flex flex-col gap-1.5 text-sm font-medium text-fg-secondary">
          Début
          <TextInput id={`${id}-start`} type="time" step={300} disabled={disabled} value={start} onChange={(e) => onChange(e.target.value, end)} />
        </label>
        <label htmlFor={`${id}-end`} className="flex flex-col gap-1.5 text-sm font-medium text-fg-secondary">
          Fin
          <TextInput id={`${id}-end`} type="time" step={300} disabled={disabled} value={end} onChange={(e) => onChange(start, e.target.value)} />
        </label>
      </div>
      <p className="min-h-5 text-sm text-fg-muted" aria-live="polite">
        {minutes === null ? "" : minutes === 0 ? "Le début et la fin sont identiques." : `${formatDuration(minutes)}${overnight ? " · se termine le lendemain" : ""}`}
      </p>
    </div>
  );
}
