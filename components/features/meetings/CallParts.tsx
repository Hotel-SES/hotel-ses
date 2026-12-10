"use client";

import { useEffect, useState } from "react";
import { VideoTrack, isTrackReference, useIsSpeaking, useTrackToggle, type TrackReferenceOrPlaceholder } from "@livekit/components-react";
import { Track, type Participant } from "livekit-client";
import { Mic, MicOff, MonitorUp, PhoneOff, Video, VideoOff } from "lucide-react";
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
  return (
    <div className={cn("relative grid min-h-0 min-w-0 place-items-center overflow-hidden rounded-xl border border-border bg-surface-raised", speaking && !screen && "ring-2 ring-success", className)}>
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
    </div>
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
