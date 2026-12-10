"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useTracks } from "@livekit/components-react";
import { Track } from "livekit-client";
import { ChevronDown, LoaderCircle, Video } from "lucide-react";
import { ButtonLink } from "@/components/ui/button-link";
import { cn } from "@/lib/utils";
import { CallControls, CallTile, useCallClock } from "./CallParts";
import { useCall } from "./CallProvider";
import { MeetingLinkButton, PreJoin } from "./PreJoin";

/** Screen sharing needs a computer's browser: phones have no getDisplayMedia. */
const canShare = () => typeof navigator !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
const noSubscribe = () => () => {};

/**
 * A meeting's room (/meetings/<id>), reached by its link, the ring or the line in the
 * conversation: first the preparation screen (PreJoin), then the call. « Réduire » goes
 * back to the conversation and the call goes on in its floating view (MiniCall).
 */
export function MeetingStage({ meetingId, conversationId, title, ended, me }: { meetingId: number; conversationId: number; title: string; ended: boolean; me: { name: string; username: string } }) {
  const { call, status, error, join } = useCall();
  const router = useRouter();
  const here = call?.meetingId === meetingId;
  const busyElsewhere = call !== null && !here;

  const back = `/messages/${conversationId}`;
  // hung up here: back to the conversation, once the server has ended it if it is over
  const wasHere = useRef(false);
  useEffect(() => {
    if (here) wasHere.current = true;
    else if (wasHere.current && status === "idle") router.replace(back);
  }, [here, status, router, back]);

  if (here && status === "connected") return <InCall meetingId={meetingId} title={title} onMinimize={() => router.push(back)} />;
  if (!ended && status !== "leaving" && !wasHere.current) {
    return (
      <PreJoin
        meetingId={meetingId}
        title={title}
        me={me}
        busy={status === "connecting"}
        note={busyElsewhere ? "Vous êtes déjà dans une autre réunion : la rejoindre quitte l’autre." : status === "failed" ? error : undefined}
        joinLabel={busyElsewhere ? "Quitter l’autre et rejoindre" : status === "failed" ? "Réessayer" : "Rejoindre"}
        onJoin={(choice) => void join(meetingId, choice)}
      />
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 bg-bg px-6 pt-[var(--safe-top)] text-center text-fg">
      <span className="grid size-16 place-items-center rounded-full bg-surface-hover text-fg-muted [&>svg]:size-7">
        {status === "leaving" ? <LoaderCircle className="animate-spin" aria-hidden /> : <Video aria-hidden />}
      </span>
      <p className="text-lg font-medium">{title}</p>
      <p className="text-sm text-fg-muted" role="status">
        {ended ? "Cette réunion est terminée." : "Vous avez quitté la réunion."}
      </p>
      <ButtonLink href={back} variant="ghost">
        Retour à la discussion
      </ButtonLink>
    </div>
  );
}

/** The call itself: everyone's tiles, the shared screen first; the controls at the bottom. */
function InCall({ meetingId, title, onMinimize }: { meetingId: number; title: string; onMinimize: () => void }) {
  const { call, deviceError, leave } = useCall();
  const clock = useCallClock(call?.startedAt);
  const share = useSyncExternalStore(noSubscribe, canShare, () => false);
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
  // two people: the other fills the screen, oneself in a corner (as on a phone call)
  const duo = screens.length === 0 && others.length === 1 && me;
  const grid = duo ? others : people;
  const cols = grid.length <= 1 ? 1 : grid.length <= 4 ? 2 : 3;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-bg pt-[var(--safe-top)] text-fg">
      <header className="flex h-14 shrink-0 items-center gap-2 px-2">
        <button type="button" onClick={onMinimize} aria-label="Réduire : la réunion continue" title="Réduire" className="focus-ring grid size-10 place-items-center rounded-full text-fg-secondary transition-colors hover:bg-surface-hover hover:text-fg">
          <ChevronDown className="size-5" aria-hidden />
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-medium leading-tight">{title}</p>
          <p className="text-xs tabular-nums text-fg-muted">{clock}</p>
        </div>
        <MeetingLinkButton meetingId={meetingId} />
      </header>

      {deviceError && (
        <p className="mx-3 mb-2 rounded-lg border border-border bg-surface px-3 py-2 text-sm text-fg-secondary" role="alert">
          {deviceError}
        </p>
      )}

      <div className="relative min-h-0 flex-1 px-2">
        {screens.length > 0 ? (
          <div className="flex h-full flex-col gap-2 md:flex-row">
            <CallTile trackRef={screens[0]} className="min-h-0 flex-1" />
            <div className="flex shrink-0 gap-2 overflow-auto md:w-56 md:flex-col">
              {people.map((t) => (
                <CallTile key={t.participant.identity} trackRef={t} className="aspect-video w-40 shrink-0 md:w-full" />
              ))}
            </div>
          </div>
        ) : (
          <div className="grid h-full auto-rows-fr gap-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
            {grid.map((t) => (
              <CallTile key={t.participant.identity} trackRef={t} />
            ))}
          </div>
        )}
        {duo && <CallTile trackRef={me} compact className="absolute right-4 top-2 aspect-[3/4] w-24 shadow-lg md:w-40 md:aspect-video" />}
        {others.length === 0 && screens.length === 0 && (
          <p className="absolute inset-x-0 top-4 mx-auto w-fit rounded-full border border-border bg-surface/90 px-3 py-1 text-sm text-fg-secondary backdrop-blur" role="status">
            En attente des autres…
          </p>
        )}
      </div>

      <footer className={cn("flex shrink-0 justify-center px-4 pt-3", "pb-[calc(1rem+var(--safe-bottom))]")}>
        <CallControls share={share} onHangUp={leave} />
      </footer>
    </div>
  );
}
