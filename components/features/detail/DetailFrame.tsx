"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { ResponsiveSheet } from "@/components/app/ResponsiveSheet";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type DetailFrameKind = "sheet" | "page";

/**
 * Where a room or a request shows: a modal over the list (`sheet`), or a full page after
 * a refresh or from a link. `view` names what is inside: when it changes (the form in
 * place of the details), the focus goes to the new content.
 */
export function DetailFrame({
  frame,
  view,
  title,
  description,
  wide = false,
  footer,
  onClose,
  children,
}: {
  frame: DetailFrameKind;
  view: string;
  title: string;
  description?: string;
  /** Two columns side by side on a computer; a form stays narrow. */
  wide?: boolean;
  /** The buttons at the bottom: side by side, sharing the width on a phone. */
  footer?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const content = useRef<HTMLDivElement>(null);
  const shown = useRef(view);
  useEffect(() => {
    if (shown.current === view) return;
    shown.current = view;
    content.current?.focus({ preventScroll: true });
    content.current?.scrollIntoView({ block: "start" });
  }, [view]);

  const body = (
    <div ref={content} tabIndex={-1} className="scroll-mt-24 outline-none">
      {children}
    </div>
  );
  // new buttons per view: a reused one would become the form's submit button during its own click
  const buttons = footer && <div key={view} className="flex w-full gap-2 max-sm:[&>*]:flex-1 sm:justify-end [&>*]:justify-center">{footer}</div>;

  if (frame === "page")
    return (
      <section className={cn("mx-auto flex w-full flex-col gap-4", wide ? "max-w-4xl" : "max-w-2xl")} aria-label={title}>
        <header>
          <Button variant="ghost" size="touch" className="-ml-2 px-2" onClick={onClose} leftIcon={<ChevronLeft className="size-4" aria-hidden />}>
            Retour à la liste
          </Button>
          <h2 className="mt-1 text-lg font-semibold tracking-tight">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-fg-muted">{description}</p>}
        </header>
        {body}
        {buttons && <div className="border-t border-border pt-4">{buttons}</div>}
      </section>
    );

  return (
    <ResponsiveSheet open onOpenChange={(open) => !open && onClose()} size={wide ? "xl" : "md"} title={title} description={description} footer={buttons}>
      {body}
    </ResponsiveSheet>
  );
}
