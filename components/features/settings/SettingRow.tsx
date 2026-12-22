import type { ReactNode } from "react";

/** One setting: label and help text on the left, its control on the right (stacked on phones). */
export function SettingRow({ label, description, children }: { label: string; description?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0 sm:flex-1">
        <p className="text-sm font-medium text-fg">{label}</p>
        {description && <p className="mt-0.5 text-sm text-fg-muted">{description}</p>}
      </div>
      {/* a control, or a sentence explaining why there is none: either way it keeps to its side */}
      <div className="sm:w-72 sm:shrink-0">{children}</div>
    </div>
  );
}
