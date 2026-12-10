"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { VideoTrack, isTrackReference, useIsSpeaking, useTrackToggle, type TrackReferenceOrPlaceholder } from "@livekit/components-react";
import { Track, type Participant } from "livekit-client";
import { Maximize, Maximize2, Mic, MicOff, MonitorUp, PhoneOff, Video, VideoOff, X } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { FloatingDock, type FloatingDockItem } from "@/components/ui/floating-dock";
import { avatarSrc } from "@/lib/avatar";
import { cn } from "@/lib/utils";

/* What the call in its conversation (ConversationCall) and its floating view (MiniCall) share. */

/** « Rejoindre » and anything live: the success colour, on a Button or ButtonLink. */
export const JOIN_LOOK = "bg-success text-bg hover:bg-success hover:brightness-110";

/** « 03:12 », « 1:04:09 »: time since the meeting started, ticking. */
export function useCallClock(startedAt: string | undefined): string {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  if (!startedAt) return "";
  const s = Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 1000));
  const two = (n: number) => String(n).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${two(Math.floor(s / 60))}:${two(s % 60)}`;
}

/** The username a person's pass carries (lib/server/livekit.ts), for their photo. */
function usernameOf(participant: Participant): string | null {
  try {
    return (JSON.parse(participant.metadata ?? "{}") as { username?: string }).username || null;
  } catch {
    return null;
  }
}

/** One person, or a shared screen: the video when there is one, else their photo; a ring while they speak. */
/** `compact`: no name chip (small views); `tiny`: also a small photo (the phone's strip). */
export function CallTile({ trackRef, compact = false, tiny = false, className }: { trackRef: TrackReferenceOrPlaceholder; compact?: boolean; tiny?: boolean; className?: string }) {
  const participant = trackRef.participant;
  const speaking = useIsSpeaking(participant);
  const screen = trackRef.source === Track.Source.ScreenShare;
  const showVideo = isTrackReference(trackRef) && !trackRef.publication.isMuted;
  const name = participant.name || "Participant";
  const [enlarged, setEnlarged] = useState(false);
  const canEnlarge = screen && showVideo && !tiny;
  return (
    <div
      onDoubleClick={canEnlarge ? () => setEnlarged(true) : undefined}
      className={cn("relative grid min-h-0 min-w-0 place-items-center overflow-hidden rounded-xl border border-border bg-surface-raised", speaking && !screen && "ring-2 ring-success", className)}
    >
      {showVideo ? (
        <VideoTrack trackRef={trackRef} className={cn("size-full", screen ? "object-contain" : "object-cover", participant.isLocal && !screen && "-scale-x-100")} />
      ) : (
        <Avatar src={avatarSrc({ username: usernameOf(participant) })} name={name} size="lg" className={cn(tiny ? "size-8 text-xs" : compact ? "size-12" : "size-20 text-2xl")} />
      )}
      {!compact && !tiny && (
        <span className="absolute bottom-2 left-2 flex max-w-[calc(100%-1rem)] items-center gap-1.5 rounded-md bg-surface/85 px-2 py-0.5 text-xs font-medium text-fg backdrop-blur">
          {!participant.isMicrophoneEnabled && !screen && <MicOff className="size-3.5 shrink-0" aria-label="Micro coupé" />}
          <span className="truncate">{screen ? `Écran de ${name}` : participant.isLocal ? `${name} (vous)` : name}</span>
        </span>
      )}
      {canEnlarge && (
        <button
          type="button"
          onClick={() => setEnlarged(true)}
          className="focus-ring absolute right-2 top-2 flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface/90 px-3 text-xs font-medium text-fg backdrop-blur transition-colors hover:bg-surface"
        >
          <Maximize2 className="size-3.5" aria-hidden />
          Agrandir
        </button>
      )}
      {enlarged && isTrackReference(trackRef) && <ShareLightbox trackRef={trackRef} name={name} onClose={() => setEnlarged(false)} />}
    </div>
  );
}

/**
 * A shared screen, large, over the whole app (« Agrandir » or a double click on its tile):
 * never cropped; « Plein écran » gives it the screen; Échap or « Fermer » goes back.
 */
function ShareLightbox({ trackRef, name, onClose }: { trackRef: TrackReferenceOrPlaceholder; name: string; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const watch = new ResizeObserver(([entry]) => setRoom({ w: entry.contentRect.width, h: entry.contentRect.height }));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const [wide, setWide] = useState(false);
  const measure = (e: { currentTarget: HTMLVideoElement }) => setWide(e.currentTarget.videoWidth > e.currentTarget.videoHeight);
  // a wide screen on an upright phone: a quarter turn uses the height, as video players do
  const turn = wide && room.h > room.w;
  useEffect(() => {
    // in full screen the browser's own Échap leaves it first
    const key = (e: KeyboardEvent) => e.key === "Escape" && !document.fullscreenElement && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  if (!isTrackReference(trackRef)) return null;
  return createPortal(
    <div className="fixed inset-0 z-[90] flex flex-col bg-neutral-950/60 p-3 pt-[calc(var(--safe-top)+0.75rem)] backdrop-blur-[2px] dark:bg-black/80 md:p-6" role="dialog" aria-modal="true" aria-label={`Écran de ${name}`} onClick={onClose}>
      <div ref={box} className="mx-auto flex min-h-0 w-full max-w-[min(100%,calc((100dvh-6rem)*16/9))] flex-1 flex-col overflow-hidden rounded-xl border border-border bg-surface" onClick={(e) => e.stopPropagation()}>
        <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border px-3 text-sm text-fg">
          <MonitorUp className="size-4 text-fg-muted" aria-hidden />
          <span className="min-w-0 flex-1 truncate font-medium">Écran de {name}</span>
          {typeof document !== "undefined" && document.fullscreenEnabled && (
            <button type="button" onClick={() => void box.current?.requestFullscreen()} className="focus-ring flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-fg-secondary transition-colors hover:bg-surface-hover hover:text-fg">
              <Maximize className="size-3.5" aria-hidden />
              Plein écran
            </button>
          )}
          <button type="button" onClick={onClose} aria-label="Fermer" title="Fermer (Échap)" className="focus-ring grid size-8 place-items-center rounded-full text-fg-secondary transition-colors hover:bg-surface-hover hover:text-fg">
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <div ref={stage} className="relative min-h-0 flex-1 overflow-hidden bg-surface-raised">
          <div
            className="absolute left-1/2 top-1/2"
            style={turn ? { width: room.h, height: room.w, transform: "translate(-50%, -50%) rotate(90deg)" } : { width: "100%", height: "100%", transform: "translate(-50%, -50%)" }}
          >
            <VideoTrack trackRef={trackRef} onLoadedMetadata={measure} onResize={measure} className="size-full object-contain" />
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

/** Micro, caméra, (on a computer) partager l’écran, quitter: the shared dock (components/ui/floating-dock). */
export function CallControls({ onHangUp, small = false, share = false, extra = [] }: { onHangUp?: () => void; small?: boolean; share?: boolean; extra?: FloatingDockItem[] }) {
  const mic = useTrackToggle({ source: Track.Source.Microphone });
  const camera = useTrackToggle({ source: Track.Source.Camera });
  const screen = useTrackToggle({ source: Track.Source.ScreenShare });
  const items: FloatingDockItem[] = [
    { id: "mic", icon: mic.enabled ? <Mic aria-hidden /> : <MicOff aria-hidden />, label: mic.enabled ? "Couper le micro" : "Activer le micro", pressed: !mic.enabled, disabled: mic.pending, action: () => void mic.toggle() },
    { id: "camera", icon: camera.enabled ? <Video aria-hidden /> : <VideoOff aria-hidden />, label: camera.enabled ? "Couper la caméra" : "Activer la caméra", pressed: !camera.enabled, disabled: camera.pending, action: () => void camera.toggle() },
  ];
  if (share) items.push({ id: "share", icon: <MonitorUp aria-hidden />, label: screen.enabled ? "Arrêter le partage d’écran" : "Partager l’écran", pressed: screen.enabled, disabled: screen.pending, action: () => void screen.toggle() });
  items.push(...extra);
  if (onHangUp) items.push({ id: "leave", icon: <PhoneOff aria-hidden />, label: "Quitter la réunion", danger: true, action: onHangUp });
  return <FloatingDock items={items} size={small ? "sm" : "md"} label="Commandes de la réunion" />;
}
