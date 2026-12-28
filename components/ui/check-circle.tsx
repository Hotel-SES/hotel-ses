import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export const CHECK_CIRCLE = "grid size-5 shrink-0 place-items-center rounded-full border-2";

export const checkCircle = (checked: boolean) => cn(CHECK_CIRCLE, checked ? "border-brand bg-brand text-brand-foreground" : "border-border-strong");

export const CheckMark = () => <Check className="size-3" strokeWidth={3} aria-hidden />;

export function CheckCircle({ checked, className }: { checked: boolean; className?: string }) {
  return (
    <span className={cn(checkCircle(checked), className)} aria-hidden>
      {checked && <CheckMark />}
    </span>
  );
}
