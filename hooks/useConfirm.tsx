"use client";

import { useCallback, useState } from "react";
import { ConfirmSheet } from "@/components/features/ConfirmSheet";
import type { Actions } from "./useActions";

export type ConfirmRequest = {
  title: string;
  description: string;
  confirmLabel: string;
  pendingLabel?: string;
  tone: "primary" | "danger";
  action: () => Promise<void>;
};

export type PortalRunner = Actions;

export function useConfirm({ run, isPending }: Pick<PortalRunner, "run" | "isPending">) {
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  const cancel = useCallback(() => setRequest(null), []);
  const ask = useCallback((r: ConfirmRequest) => setRequest(r), []);

  const element = (
    <ConfirmSheet
      open={request !== null}
      title={request?.title ?? ""}
      description={request?.description ?? ""}
      confirmLabel={request?.confirmLabel ?? ""}
      pendingLabel={request?.pendingLabel}
      tone={request?.tone}
      pending={isPending}
      onConfirm={() => {
        if (!request) return;
        const { action } = request;
        run(async () => {
          await action();
          setRequest(null);
        });
      }}
      onCancel={cancel}
    />
  );

  return { ask, cancel, element };
}
