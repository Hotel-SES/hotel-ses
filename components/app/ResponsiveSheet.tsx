"use client";

import type { ReactNode } from "react";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { SM_UP, useMediaQuery } from "@/hooks/useMediaQuery";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

interface ResponsiveSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  footer?: ReactNode;
  placeholder?: boolean;
  size?: "md" | "lg" | "xl";
  className?: string;
  children: ReactNode;
}

const DESKTOP_WIDTH = {
  md: "max-w-[28rem]",
  lg: "max-w-[40rem]",
  xl: "max-w-[56rem]",
} as const;

export function ResponsiveSheet({
  open,
  onOpenChange,
  title,
  description,
  footer,
  placeholder = false,
  size = "md",
  className,
  children,
}: ResponsiveSheetProps) {
  const desktop = useMediaQuery(SM_UP);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={desktop ? "center" : "bottom"}
        placeholder={placeholder}
        className={cn(
          "border-border bg-surface text-fg",
          desktop ? DESKTOP_WIDTH[size] : "max-h-[92dvh] max-w-none pb-[var(--safe-bottom)]",
          className
        )}
      >
        <SheetHeader className="border-b border-border sm:pl-6">
          <SheetTitle className="text-lg">{title}</SheetTitle>
          {description && <SheetDescription className="text-fg-muted">{description}</SheetDescription>}
        </SheetHeader>
        <SheetBody className="px-5 py-4 sm:px-6">
          {children}
        </SheetBody>
        {footer && <SheetFooter className="border-border px-5 sm:px-6">{footer}</SheetFooter>}
      </SheetContent>
    </Sheet>
  );
}

export function SheetActions({
  onCancel,
  cancelDisabled,
  cancelLabel = "Annuler",
  secondary,
  children,
}: {
  onCancel: () => void;
  cancelDisabled?: boolean;
  cancelLabel?: string;
  secondary?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
      {secondary && <div className="sm:mr-auto">{secondary}</div>}
      <Button variant="outline" onClick={onCancel} disabled={cancelDisabled} className="justify-center">
        {cancelLabel}
      </Button>
      {children}
    </div>
  );
}
