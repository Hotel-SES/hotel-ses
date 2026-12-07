"use client";

import { useId, useState } from "react";
import { Paintbrush, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HoursFields } from "@/components/features/hr/HoursFields";
import { ABSENCE_LABEL, SHIFT_PRESETS, paintLabel, type AbsenceKind, type Paint } from "@/lib/calendar";
import { plural } from "@/lib/format";
import { cn } from "@/lib/utils";

type ChoiceId = "matin" | "soir" | "nuit" | "custom" | "off" | "usual" | AbsenceKind;

const ABSENCES: AbsenceKind[] = ["leave", "sick", "other"];

/** The value a chip paints. */
function paintFor(choice: ChoiceId, custom: { start: string; end: string }): Paint {
  switch (choice) {
    case "custom":
      return { kind: "hours", hours: custom };
    case "off":
    case "usual":
      return { kind: choice };
    case "leave":
    case "sick":
    case "other":
      return { kind: "absence", absence: choice };
    default: {
      const preset = SHIFT_PRESETS.find((p) => p.label.toLowerCase() === choice);
      if (!preset) throw new Error("Unknown shift " + choice);
      return { kind: "hours", hours: { start: preset.start, end: preset.end } };
    }
  }
}

/**
 * The planning's paint palette: pick a value, then tap (or drag across) the days it goes
 * on, then « Appliquer ». Nothing is saved until then, and each person is told once.
 */
export function PaintBar({
  paint,
  onPaint,
  count,
  pending,
  onApply,
  onClearSelection,
}: {
  /** The value chosen, or null: tapping a day opens it, as before. */
  paint: Paint | null;
  onPaint: (paint: Paint | null) => void;
  /** Days chosen so far. */
  count: number;
  pending: boolean;
  onApply: () => void;
  onClearSelection: () => void;
}) {
  const id = useId();
  const [choice, setChoice] = useState<ChoiceId | null>(null);
  const [custom, setCustom] = useState({ start: "09:00", end: "17:00" });

  const pick = (next: ChoiceId) => {
    if (next === choice) {
      setChoice(null);
      onPaint(null);
      return;
    }
    setChoice(next);
    onPaint(paintFor(next, custom));
  };

  const chips: { id: ChoiceId; label: string; detail?: string; tone?: "away" }[] = [
    ...SHIFT_PRESETS.map((p) => ({ id: p.label.toLowerCase() as ChoiceId, label: p.label, detail: `${p.start}–${p.end}` })),
    { id: "custom", label: "Autres horaires" },
    { id: "off", label: "Repos" },
    { id: "usual", label: "Habituel", detail: "effacer" },
    ...ABSENCES.map((a) => ({ id: a as ChoiceId, label: ABSENCE_LABEL[a], tone: "away" as const })),
  ];

  return (
    <div className={cn("mb-4 rounded-lg border p-3", paint ? "border-brand" : "border-border")}>
      <div className="mb-2 flex items-center gap-2">
        <Paintbrush className="size-4 text-fg-muted" aria-hidden />
        <p className="text-sm font-medium text-fg">Remplir plusieurs jours</p>
        <p className="hidden text-xs text-fg-muted sm:block">Choisissez, touchez ou glissez sur les jours, puis appliquez.</p>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Valeur à mettre">
        {chips.map((c) => {
          const on = choice === c.id;
          return (
            <button
              key={c.id}
              type="button"
              aria-pressed={on}
              onClick={() => pick(c.id)}
              className={cn(
                "focus-ring min-h-9 rounded-full border px-3 text-sm transition-colors",
                on ? "border-brand bg-brand-subtle text-fg" : "border-border text-fg-secondary hover:bg-surface-hover",
                c.tone === "away" && !on && "text-warning"
              )}
            >
              {c.label}
              {c.detail && <span className="ml-1 text-fg-muted">{c.detail}</span>}
            </button>
          );
        })}
      </div>
      {choice === "custom" && (
        <div className="mt-3 max-w-sm">
          <HoursFields
            id={`${id}-custom`}
            start={custom.start}
            end={custom.end}
            shortcuts={false}
            onChange={(start, end) => {
              setCustom({ start, end });
              if (start && end && start !== end) onPaint({ kind: "hours", hours: { start, end } });
            }}
          />
        </div>
      )}
      {paint && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border-subtle pt-3">
          <p className="min-w-0 flex-1 text-sm text-fg-secondary" aria-live="polite">
            {count ? (
              <>
                <strong className="font-semibold text-fg">{plural(count, "jour")}</strong> → {paintLabel(paint)}
              </>
            ) : (
              `Touchez les jours à mettre en « ${paintLabel(paint)} ».`
            )}
          </p>
          {count > 0 && (
            <Button type="button" variant="ghost" size="sm" onClick={onClearSelection} disabled={pending} leftIcon={<X className="size-3.5" aria-hidden />}>
              Vider
            </Button>
          )}
          <Button type="button" variant="primary" size="sm" onClick={onApply} disabled={!count} isLoading={pending} loadingText="Enregistrement">
            Appliquer
          </Button>
        </div>
      )}
    </div>
  );
}
