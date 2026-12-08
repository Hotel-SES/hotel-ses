import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/** The round tick's frame, for a variant of its own (a reminder left for a colleague). */
export const CHECK_CIRCLE = "grid size-5 shrink-0 place-items-center rounded-full border-2";

/** The round tick's classes: filled with the brand colour when checked. */
export const checkCircle = (checked: boolean) => cn(CHECK_CIRCLE, checked ? "border-brand bg-brand text-brand-foreground" : "border-border-strong");

/** The tick inside the circle. */
export const CheckMark = () => <Check className="size-3" strokeWidth={3} aria-hidden />;

/**
 * The round tick of a list where several things are picked (people for a group or an
 * event). Only a picture: the row around it is the checkbox (role, aria-checked).
 */
export function CheckCircle({ checked, className }: { checked: boolean; className?: string }) {
  return (
    <span className={cn(checkCircle(checked), className)} aria-hidden>
      {checked && <CheckMark />}
    </span>
  );
}
