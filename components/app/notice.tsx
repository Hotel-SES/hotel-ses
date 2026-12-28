"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { VelocityToast } from "@/components/ui/velocity-toast";

export type NoticeTone = "success" | "danger";
export type NoticeAction = { label: string; onClick: () => void };
export type Flash = (tone: NoticeTone, text: string, action?: NoticeAction) => void;

type Notice = { id: number; tone: NoticeTone; text: string; action?: NoticeAction };

const DURATION: Record<NoticeTone, number> = { success: 4000, danger: 8000 };
const ACTION_DURATION = 7000;

const FlashContext = createContext<Flash>(() => {});

export function NoticeProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<Notice | null>(null);
  const [open, setOpen] = useState(false);
  const nextId = useRef(0);

  const flash = useCallback<Flash>((tone, text, action) => {
    setNotice({ id: ++nextId.current, tone, text, action });
    setOpen(true);
  }, []);

  const dismiss = useCallback(() => setOpen(false), []);

  return (
    <FlashContext.Provider value={flash}>
      {children}
      <VelocityToast
        open={open && notice !== null}
        messageKey={notice?.id}
        title={notice?.text ?? ""}
        variant={notice?.tone === "danger" ? "error" : "success"}
        action={notice?.action}
        duration={notice?.action ? ACTION_DURATION : DURATION[notice?.tone ?? "success"]}
        onDismiss={dismiss}
      />
    </FlashContext.Provider>
  );
}

export function useFlash(): Flash {
  return useContext(FlashContext);
}
