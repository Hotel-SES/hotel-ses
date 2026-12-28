/** Class strings for UI roles shared across components (one definition each). */

/**
 * A phone panel between the top bar (3.5rem) and the tab bar (4rem): the same 0.75rem at the
 * sides and 0.5rem from each bar, whichever bar opens it (the menu, the notifications).
 */
const PHONE_PANEL = "fixed inset-x-3 w-auto max-w-none max-h-[calc(100dvh-var(--safe-top)-8.5rem-var(--safe-bottom))]";
/** Opened from the top bar: hangs below it. */
export const PHONE_PANEL_BELOW_TOP_BAR = `${PHONE_PANEL} top-[calc(var(--safe-top)+4rem)] mt-0 origin-top`;
/** Opened from the tab bar: rises above it. */
export const PHONE_PANEL_ABOVE_TAB_BAR = `${PHONE_PANEL} bottom-[calc(4.5rem+var(--safe-bottom))] origin-bottom`;

/** Leading icon inside a 44px input (search, date, phone, passcode). Pad the input with `pl-9`. */
export const INPUT_ICON = "pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-muted";
