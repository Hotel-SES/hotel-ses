"use client";

import type { ReactNode } from "react";
import { ResponsiveSheet, SheetActions } from "@/components/app/ResponsiveSheet";
import { Button } from "@/components/ui/button";

export function ConfirmSheet({
  open,
  title,
  description,
  confirmLabel,
  pendingLabel = "Mise à jour",
  tone = "primary",
  pending,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  pendingLabel?: string;
  tone?: "primary" | "danger";
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={(o) => !o && !pending && onCancel()}
      title={title}
      footer={
        <SheetActions onCancel={onCancel} cancelDisabled={pending}>
          <Button
            variant={tone === "danger" ? "destructive" : "primary"}
            onClick={onConfirm}
            isLoading={pending}
            loadingText={pendingLabel}
            className="justify-center"
          >
            {confirmLabel}
          </Button>
        </SheetActions>
      }
    >
      <p className="text-sm text-fg-secondary">{description}</p>
    </ResponsiveSheet>
  );
}
