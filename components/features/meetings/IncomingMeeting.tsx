"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Video, X } from "lucide-react";
import { useRinging } from "@/components/app/LiveBadges";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { JOIN_LOOK } from "./CallParts";
import { useCall } from "./CallProvider";

/** Two soft notes every few seconds; silent where the browser has not allowed sound yet. */
function useRingTone(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    const ctx = Ctx ? new Ctx() : null;
    const ring = () => {
      navigator.vibrate?.([250, 150, 250]);
      if (!ctx || ctx.state !== "running") return;
      [0, 0.22].forEach((delay, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = i ? 660 : 880;
        gain.gain.setValueAtTime(0.0001, ctx.currentTime + delay);
        gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + delay + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + 0.2);
        osc.connect(gain).connect(ctx.destination);
        osc.start(ctx.currentTime + delay);
        osc.stop(ctx.currentTime + delay + 0.22);
      });
    };
    void ctx?.resume().then(ring, ring);
    const timer = setInterval(ring, 3000);
    return () => {
      clearInterval(timer);
      void ctx?.close();
    };
  }, [active]);
}

/**
 * A meeting started in one of my conversations, or a planned one at its start, rings on
 * every page: who started it (or its title), « Rejoindre » or « Ignorer ». Not while I am
 * already in that conversation's call or preparing it.
 */
export function IncomingMeeting() {
  const { ringing, dismiss } = useRinging();
  const { call, preparing, prepare } = useCall();
  const router = useRouter();
  const pathname = usePathname();
  const show = ringing !== null && call?.conversationId !== ringing.conversationId && preparing?.conversationId !== ringing.conversationId;
  useRingTone(show);
  if (!show) return null;

  return (
    <div className="fixed inset-x-3 top-[calc(var(--safe-top)+0.75rem)] z-[60] mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-border bg-surface p-3 text-fg shadow-2xl print:hidden" role="alertdialog" aria-label="Réunion entrante">
      <span className="grid size-11 shrink-0 animate-pulse place-items-center rounded-full bg-success text-bg [&>svg]:size-5">
        <Video aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-medium">{ringing.plan ? ringing.plan.title : ringing.by || "Quelqu’un"}</p>
        <p className="truncate text-sm text-fg-muted">{ringing.plan ? "La réunion prévue commence" : "vous invite à une réunion"}</p>
      </div>
      <Button variant="secondary" size="icon" onClick={dismiss} aria-label="Ignorer" title="Ignorer" className="rounded-full">
        <X className="size-5" aria-hidden />
      </Button>
      <Button
        variant="primary"
        onClick={() => {
          dismiss();
          prepare({ meetingId: ringing.meetingId, conversationId: ringing.conversationId, plan: ringing.plan && { eventId: ringing.plan.eventId, occurrence: ringing.plan.occurrence } });
          if (pathname !== `/messages/${ringing.conversationId}`) router.push(`/messages/${ringing.conversationId}`);
        }}
        className={cn(JOIN_LOOK, "shrink-0 rounded-full")}
      >
        Rejoindre
      </Button>
    </div>
  );
}
