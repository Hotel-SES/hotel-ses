"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, Video } from "lucide-react";
import { useActions } from "@/hooks/useActions";
import { startMeeting } from "@/app/meeting-actions";
import { cn } from "@/lib/utils";
import { JOIN_LOOK } from "./CallParts";
import { useCall } from "./CallProvider";

/** A conversation's camera: a meeting with its members (the live one if there is one), or back to mine. */
export function StartMeetingButton({ conversationId, className }: { conversationId: number; className: string }) {
  const { call, setMinimized, prepare } = useCall();
  const { flash } = useActions();
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const inIt = call?.conversationId === conversationId;
  const label = inIt ? "Revenir à la réunion" : "Démarrer une réunion";

  const start = async () => {
    if (inIt) return setMinimized(false);
    setStarting(true);
    const res = await startMeeting(conversationId).catch(() => null);
    setStarting(false);
    if (res?.success) prepare({ meetingId: res.data.id, conversationId });
    else flash("danger", res?.error || "Impossible de démarrer la réunion.");
  };

  return (
    <button type="button" onClick={() => void start()} disabled={starting} aria-label={label} title={label} className={cn(className, inIt && JOIN_LOOK)}>
      {starting ? <LoaderCircle className="animate-spin" aria-hidden /> : <Video aria-hidden />}
    </button>
  );
}
