"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMaybeRoomContext, useTracks } from "@livekit/components-react";
import { Track } from "livekit-client";
import { ChevronDown, Maximize2, MessageSquareText, Minimize2, PhoneOff, PictureInPicture2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { CallControls, CallTile, useCallClock } from "./CallParts";
import { useCall } from "./CallProvider";
import { MeetingLinkButton, PreJoin } from "./PreJoin";

const PHONE = "(max-width: 767px)";
const watchPhone = (change: () => void) => {
  const query = window.matchMedia(PHONE);
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
};
/** A phone-sized screen (below Tailwind's md), followed as the window changes. */
export const useIsPhone = () => useSyncExternalStore(watchPhone, () => window.matchMedia(PHONE).matches, () => false);

/** Screen sharing needs a computer's browser: phones have no getDisplayMedia. */
const canShare = () => !!navigator.mediaDevices?.getDisplayMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
const noSubscribe = () => () => {};

const ICON = "focus-ring grid size-9 shrink-0 place-items-center rounded-full text-fg-secondary transition-colors hover:bg-surface-hover hover:text-fg [&>svg]:size-[18px]";
const MIN_HEIGHT = 220;

/**
 * The call of this conversation, inside it (ThreadPane), above the messages:
 * - first its preparation (PreJoin), in place: no page of its own;
 * - computer: a band whose height the handle sets; « Plein écran » gives it the page,
 *   « Réduire » sends it to the floating view (MiniCall);
 * - phone: the full screen, or a strip over the messages after « Discussion » (minimized).
 * `incoming`: messages from the others so far, for the badge on « Discussion ».
 * `?join=<meeting>` (a shared link, a phone alert: /meetings/<id> sends here) opens the preparation.
 */
export function ConversationCall({ conversationId, title, me, incoming }: { conversationId: number; title: string; me: { name: string; username: string }; incoming: number }) {
  const room = useMaybeRoomContext();
  const { call, status, error, joinPrepared, preparing, prepare, cancelPrepare } = useCall();
  const router = useRouter();
  const pathname = usePathname();
  const asked = Number(useSearchParams().get("join")) || null;
  const phone = useIsPhone();

  useEffect(() => {
    if (!asked) return;
    if (call?.meetingId !== asked) prepare({ meetingId: asked, conversationId });
    router.replace(pathname, { scroll: false });
  }, [asked, call?.meetingId, conversationId, prepare, router, pathname]);

  const inThis = call?.conversationId === conversationId && status === "connected";
  if (preparing?.conversationId === conversationId && !(inThis && call?.meetingId === preparing.meetingId)) {
    const busyElsewhere = call !== null && call.meetingId !== preparing.meetingId;
    return (
      <section aria-label="Rejoindre la réunion" className={cn("flex shrink-0 flex-col bg-bg", phone ? "fixed inset-0 z-[70] pt-[var(--safe-top)]" : "h-[clamp(16rem,40vh,24rem)] border-b border-border")}>
        <PreJoin
          key={preparing.plan ? `${preparing.plan.eventId}@${preparing.plan.occurrence}` : preparing.meetingId}
          meetingId={preparing.meetingId}
          title={title}
          me={me}
          phone={phone}
          busy={status === "connecting"}
          note={busyElsewhere ? "Vous êtes déjà dans une autre réunion : la rejoindre quitte l’autre." : status === "failed" ? error : undefined}
          joinLabel={busyElsewhere ? "Quitter l’autre et rejoindre" : status === "failed" ? "Réessayer" : "Rejoindre"}
          onJoin={(choice) => void joinPrepared(choice)}
          onCancel={cancelPrepare}
        />
      </section>
    );
  }
  if (!room || !inThis) return null;
  return <DockedCall incoming={incoming} />;
}

function DockedCall({ incoming }: { incoming: number }) {
  const { call, leave, deviceError, minimized, setMinimized } = useCall();
  const phone = useIsPhone();
  const share = useSyncExternalStore(noSubscribe, canShare, () => false);
  const clock = useCallClock(call?.startedAt);
  const [full, setFull] = useState(false);
  const [height, setHeight] = useState(360);
  const drag = useRef<{ y: number; h: number } | null>(null);
  // messages read while the messages were in view; the rest make the badge
  const [seen, setSeen] = useState(incoming);
  if (phone && minimized && seen !== incoming) setSeen(incoming);

  useEffect(() => {
    if (!full) return;
    const exit = (e: globalThis.KeyboardEvent) => e.key === "Escape" && setFull(false);
    window.addEventListener("keydown", exit);
    return () => window.removeEventListener("keydown", exit);
  }, [full]);

  if (!call || (minimized && !phone)) return null;

  if (phone && minimized) {
    return (
      <div className="flex shrink-0 items-center gap-2 border-b border-border bg-surface-raised px-2 py-2">
        <button type="button" onClick={() => setMinimized(false)} aria-label="Agrandir la réunion" className="focus-ring flex min-w-0 flex-1 items-center gap-2 rounded-lg text-left">
          <Tiles strip />
          <span className="min-w-0 text-xs leading-snug">
            <span className="block font-medium text-fg">Réunion</span>
            <span className="block tabular-nums text-success">{clock}</span>
            <span className="block truncate text-fg-muted">Toucher pour agrandir</span>
          </span>
        </button>
        <button type="button" onClick={leave} aria-label="Quitter la réunion" title="Quitter" className="focus-ring grid h-9 w-12 shrink-0 place-items-center rounded-full bg-danger-solid text-white [&>svg]:size-4">
          <PhoneOff aria-hidden />
        </button>
      </div>
    );
  }

  const fill = phone || full;
  const resize = (to: number) => setHeight(Math.round(Math.min(Math.max(to, MIN_HEIGHT), window.innerHeight * 0.75)));
  const down = (e: ReactPointerEvent) => {
    drag.current = { y: e.clientY, h: height };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: ReactPointerEvent) => drag.current && resize(drag.current.h + e.clientY - drag.current.y);
  const key = (e: KeyboardEvent) => {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      resize(height + (e.key === "ArrowDown" ? 40 : -40));
    }
  };
  const badge = Math.max(0, incoming - seen);

  return (
    <>
      <section
        aria-label="Réunion en cours"
        style={fill ? undefined : { height }}
        className={cn("flex shrink-0 flex-col bg-bg text-fg", fill ? "fixed inset-0 z-[70] pt-[var(--safe-top)]" : "min-h-0")}
      >
        <div className="flex h-12 shrink-0 items-center gap-1 px-2">
          {phone && (
            <button type="button" onClick={() => setMinimized(true)} aria-label="Afficher la discussion : la réunion continue" title="Discussion" className={ICON}>
              <ChevronDown aria-hidden />
            </button>
          )}
          <p className="min-w-0 flex-1 truncate px-1 text-sm">
            <span className="font-medium">Réunion</span> <span className="tabular-nums text-fg-muted">· {clock}</span>
          </p>
          <MeetingLinkButton meetingId={call.meetingId} />
          {!phone && (
            <>
              <button type="button" onClick={() => setFull((f) => !f)} aria-label={full ? "Quitter le plein écran" : "Plein écran"} title={full ? "Quitter le plein écran (Échap)" : "Plein écran"} className={ICON}>
                {full ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setFull(false);
                  setMinimized(true);
                }}
                aria-label="Réduire dans une petite fenêtre"
                title="Réduire"
                className={ICON}
              >
                <PictureInPicture2 aria-hidden />
              </button>
            </>
          )}
        </div>
        {deviceError && (
          <p className="mx-3 mb-2 rounded-lg border border-border bg-surface px-3 py-2 text-sm text-fg-secondary" role="alert">
            {deviceError}
          </p>
        )}
        <div className="relative min-h-0 flex-1 px-2">
          <Tiles />
        </div>
        <div className={cn("flex shrink-0 justify-center px-4 pt-2", fill ? "pb-[calc(1rem+var(--safe-bottom))]" : "pb-3")}>
          <CallControls
            share={share}
            onHangUp={leave}
            small={!fill}
            extra={phone ? [{ id: "chat", icon: <MessageSquareText aria-hidden />, label: "Discussion", badge, action: () => setMinimized(true) }] : []}
          />
        </div>
      </section>
      {!fill && (
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Hauteur de la réunion"
          aria-valuenow={height}
          aria-valuemin={MIN_HEIGHT}
          tabIndex={0}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={() => (drag.current = null)}
          onKeyDown={key}
          className="focus-ring group flex h-3 shrink-0 cursor-row-resize touch-none items-center justify-center border-y border-border bg-surface-raised"
        >
          <span className="h-1 w-10 rounded-full bg-border-strong transition-colors group-hover:bg-fg-muted" aria-hidden />
        </div>
      )}
    </>
  );
}

/** Everyone's tiles: the shared screen first; two people, the other large and oneself in a corner. */
function Tiles({ strip = false }: { strip?: boolean }) {
  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false }
  );
  const screens = tracks.filter((t) => t.source === Track.Source.ScreenShare);
  const people = tracks.filter((t) => t.source === Track.Source.Camera);
  const me = people.find((t) => t.participant.isLocal);
  const others = people.filter((t) => !t.participant.isLocal);

  if (strip) {
    return (
      <span className="flex shrink-0 gap-1.5">
        {[...screens.slice(0, 1), ...others, ...(me ? [me] : [])].slice(0, 3).map((t) => (
          <CallTile key={`${t.participant.identity}-${t.source}`} trackRef={t} tiny className="h-16 w-12 rounded-lg" />
        ))}
      </span>
    );
  }

  if (screens.length > 0) {
    return (
      <div className="flex h-full flex-col gap-2 md:flex-row">
        <CallTile trackRef={screens[0]} className="min-h-0 flex-1" />
        <div className="flex shrink-0 gap-2 overflow-auto md:w-48 md:flex-col">
          {people.map((t) => (
            <CallTile key={t.participant.identity} trackRef={t} compact className="aspect-video w-36 shrink-0 md:w-full" />
          ))}
        </div>
      </div>
    );
  }

  const duo = others.length === 1 && me;
  const grid = duo ? others : people;
  const cols = grid.length <= 1 ? 1 : grid.length <= 4 ? 2 : 3;
  return (
    <>
      <div className="grid h-full auto-rows-fr gap-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {grid.map((t) => (
          <CallTile key={t.participant.identity} trackRef={t} />
        ))}
      </div>
      {duo && <CallTile trackRef={me} compact className="absolute right-4 top-2 aspect-[3/4] w-20 shadow-lg md:aspect-video md:w-36" />}
      {others.length === 0 && (
        <p className="absolute inset-x-0 top-3 mx-auto w-fit rounded-full border border-border bg-surface/90 px-3 py-1 text-sm text-fg-secondary backdrop-blur" role="status">
          En attente des autres…
        </p>
      )}
    </>
  );
}
