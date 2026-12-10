"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { ButtonLink } from "@/components/ui/button-link";
import { usePathname, useRouter } from "next/navigation";
import { useMaybeRoomContext, useSpeakingParticipants, useTracks } from "@livekit/components-react";
import { Track } from "livekit-client";
import { Maximize2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { CallControls, CallTile, JOIN_LOOK, useCallClock } from "./CallParts";
import { useCall } from "./CallProvider";
import { useIsPhone } from "./ConversationCall";

type Corner = "tl" | "tr" | "bl" | "br";

// clear of the top bar and the tab bar on a phone, of the page's edge on a computer, and of « + » (--fab-room)
const CORNERS: Record<Corner, string> = {
  tl: "left-3 top-[calc(var(--safe-top)+4.5rem)] md:left-6 md:top-20",
  tr: "right-3 top-[calc(var(--safe-top)+4.5rem)] md:right-6 md:top-20",
  bl: "left-3 bottom-[calc(var(--safe-bottom)+5.5rem)] md:left-6 md:bottom-6",
  br: "right-3 bottom-[calc(var(--safe-bottom)+5.5rem+var(--fab-room,0rem))] md:right-6 md:bottom-[calc(1.5rem+var(--fab-room,0rem))]",
};

/** The call is drawn by the page: its preparation screen, or its conversation (ConversationCall) unless reduced there (a phone shows the strip instead). */
const drawnByPage = (pathname: string, call: { meetingId: number; conversationId: number }, minimized: boolean, phone: boolean) =>
  pathname === `/meetings/${call.meetingId}` || (pathname === `/messages/${call.conversationId}` && (!minimized || phone));

/**
 * The call while one is elsewhere in the app: a floating window on a computer (whoever
 * speaks, the time, micro, caméra, agrandir, raccrocher), a video bubble on a phone
 * (hanging up is in the full view, away from stray taps). Dragged, it snaps to the
 * nearest corner; tapped, the full call comes back.
 */
export function MiniCall() {
  // its hooks need the call's room
  return useMaybeRoomContext() ? <MiniCallView /> : null;
}

function MiniCallView() {
  const { call, status, leave, minimized, setMinimized } = useCall();
  const pathname = usePathname();
  const router = useRouter();
  const phone = useIsPhone();
  const clock = useCallClock(call?.startedAt);
  const [corner, setCorner] = useState<Corner>("br");
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const start = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const tracks = useTracks([{ source: Track.Source.Camera, withPlaceholder: true }], { onlySubscribed: false });
  const speaking = useSpeakingParticipants();

  if (!call || status !== "connected" || drawnByPage(pathname, call, minimized, phone)) return null;
  const others = tracks.filter((t) => !t.participant.isLocal);
  const speaker = speaking.find((p) => !p.isLocal);
  const shown = others.find((t) => t.participant.identity === speaker?.identity) ?? others[0] ?? tracks[0];
  const open = () => {
    setMinimized(false);
    router.push(`/messages/${call.conversationId}`);
  };

  const down = (e: ReactPointerEvent) => {
    if ((e.target as Element).closest("button")) return;
    start.current = { x: e.clientX, y: e.clientY, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: ReactPointerEvent) => {
    const s = start.current;
    if (!s) return;
    const x = e.clientX - s.x;
    const y = e.clientY - s.y;
    if (!s.moved && Math.hypot(x, y) < 6) return;
    s.moved = true;
    setDrag({ x, y });
  };
  const up = (e: ReactPointerEvent) => {
    const s = start.current;
    start.current = null;
    setDrag(null);
    if (!s) return;
    if (!s.moved) return open();
    setCorner(`${e.clientY < window.innerHeight / 2 ? "t" : "b"}${e.clientX < window.innerWidth / 2 ? "l" : "r"}` as Corner);
  };

  return (
    <div
      role="region"
      aria-label="Réunion en cours"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => ((start.current = null), setDrag(null))}
      style={drag ? { transform: `translate(${drag.x}px, ${drag.y}px)` } : undefined}
      className={cn(
        "fixed z-50 touch-none select-none overflow-hidden rounded-2xl border border-border bg-surface text-fg shadow-2xl print:hidden",
        "h-40 w-28 md:h-auto md:w-80",
        !drag && "transition-[top,bottom,left,right] duration-200",
        CORNERS[corner]
      )}
    >
      {shown && <CallTile trackRef={shown} compact className="h-full rounded-none md:aspect-video md:h-auto" />}
      <span className="pointer-events-none absolute left-2 top-2 flex items-center gap-1.5 rounded-full bg-surface/85 px-2 py-0.5 text-[11px] font-medium tabular-nums text-fg backdrop-blur">
        <span className="size-1.5 rounded-full bg-success" aria-hidden />
        {clock}
      </span>
      <div className="absolute inset-x-0 bottom-0 hidden items-center justify-between bg-gradient-to-t from-surface via-surface/80 to-transparent px-2 pb-2 pt-8 md:flex">
        <span className="min-w-0 truncate text-xs font-medium">{shown?.participant.name}</span>
        <div className="flex items-center gap-1.5">
          <CallControls small onHangUp={leave} />
          <button type="button" onClick={open} aria-label="Agrandir la réunion" title="Agrandir" className="focus-ring grid size-9 place-items-center rounded-full border border-border bg-surface-raised text-fg-secondary transition-colors hover:bg-surface-hover hover:text-fg [&>svg]:size-4">
            <Maximize2 aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}

/** On a phone, above the page: the call is still on, one tap back to it. */
export function CallBanner() {
  const { call, status, minimized, setMinimized } = useCall();
  const pathname = usePathname();
  const clock = useCallClock(call?.startedAt);
  if (!call || status !== "connected" || drawnByPage(pathname, call, minimized, true)) return null;
  return (
    <ButtonLink href={`/messages/${call.conversationId}`} onClick={() => setMinimized(false)} size="sm" className={cn(JOIN_LOOK, "w-full shrink-0 rounded-none text-sm md:hidden print:hidden")}>
      <span className="size-2 animate-pulse rounded-full bg-bg" aria-hidden />
      Réunion en cours · <span className="tabular-nums">{clock}</span> · Revenir
    </ButtonLink>
  );
}
