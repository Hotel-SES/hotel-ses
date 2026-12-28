"use client";

import { useEffect, useRef, useState } from "react";
import { Link2, LoaderCircle, Mic, MicOff, Video, VideoOff, X } from "lucide-react";
import { useFlash } from "@/components/app/notice";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { FloatingDock } from "@/components/ui/floating-dock";
import { avatarSrc } from "@/lib/avatar";
import { cn } from "@/lib/utils";
import { JOIN_LOOK } from "./CallParts";
import type { JoinChoice } from "./CallProvider";
import { pageTitle } from "@/lib/brand";
import { useHotel } from "@/components/app/HotelLists";

const REFUSED = "Accès refusé : autorisez-le dans les réglages du site (icône à gauche de l’adresse).";

/** « Copier le lien » of a meeting: the phone's share sheet where there is one, else the clipboard. */
export function MeetingLinkButton({ meetingId, className }: { meetingId: number; className?: string }) {
  const flash = useFlash();
  const hotel = useHotel();
  const copy = async () => {
    const url = `${window.location.origin}/meetings/${meetingId}`;
    if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
      await navigator.share({ title: pageTitle("Réunion", hotel.name), url }).catch(() => null);
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      flash("success", "Lien de la réunion copié.");
    } catch {
      flash("danger", "Impossible de copier le lien.");
    }
  };
  return (
    <Button variant="ghost" size="sm" onClick={() => void copy()} leftIcon={<Link2 className="size-4" aria-hidden />} className={className}>
      Copier le lien
    </Button>
  );
}

/**
 * Before joining (as on Meet): one's own preview, micro on and caméra off by default; the
 * browser asks for each device here, not in the middle of the call.
 */
export function PreJoin({
  meetingId,
  title,
  me,
  note,
  joinLabel,
  busy,
  phone,
  onJoin,
  onCancel,
}: {
  /** Null: a planned meeting not opened yet (no link to share). */
  meetingId: number | null;
  title: string;
  me: { name: string; username: string };
  note?: string;
  joinLabel: string;
  busy: boolean;
  /** Full screen on a phone; a band above the messages on a computer. */
  phone: boolean;
  onJoin: (choice: JoinChoice) => void;
  onCancel: () => void;
}) {
  const [mic, setMic] = useState(true);
  const [camera, setCamera] = useState(false);
  const [problem, setProblem] = useState("");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!mic && !camera) return;
    let live: MediaStream | null = null;
    let gone = false;
    navigator.mediaDevices
      ?.getUserMedia({ audio: mic, video: camera && { facingMode: "user" } })
      .then((s) => {
        if (gone) return s.getTracks().forEach((t) => t.stop());
        live = s;
        setStream(s);
        setProblem("");
      })
      .catch(() => {
        if (gone) return;
        setProblem(`${camera ? "Caméra" : "Micro"} : ${REFUSED}`);
        if (camera) setCamera(false);
        else setMic(false);
      });
    return () => {
      gone = true;
      live?.getTracks().forEach((t) => t.stop());
      setStream(null);
    };
  }, [mic, camera]);

  useEffect(() => {
    if (video.current) video.current.srcObject = camera ? stream : null;
  }, [stream, camera]);

  // the browser has not answered yet for the devices asked
  const asking = (mic || camera) && !stream && !problem;
  // the preview lets go of the devices when this screen leaves (the cleanup above)
  const join = () => onJoin({ mic, camera });

  const preview = (
    <div className={cn("relative grid place-items-center overflow-hidden rounded-2xl border border-border bg-surface-raised", phone ? "min-h-0 w-full flex-1" : "aspect-video h-full max-h-full max-w-[60%] shrink")}>
      {camera && stream ? (
        <video ref={video} autoPlay playsInline muted className="size-full -scale-x-100 object-cover" />
      ) : (
        <Avatar src={avatarSrc({ username: me.username })} name={me.name} size="lg" className="size-20 text-2xl" />
      )}
      <span className="absolute bottom-2 left-2 rounded-md bg-surface/85 px-2 py-0.5 text-xs font-medium text-fg backdrop-blur">{me.name}</span>
      <div className="absolute bottom-2 right-2">
        <FloatingDock
          size="sm"
          label="Micro et caméra"
          items={[
            { id: "mic", icon: mic ? <Mic aria-hidden /> : <MicOff aria-hidden />, label: mic ? "Couper le micro" : "Activer le micro", pressed: !mic, disabled: busy, action: () => setMic((m) => !m) },
            { id: "camera", icon: camera ? <Video aria-hidden /> : <VideoOff aria-hidden />, label: camera ? "Couper la caméra" : "Activer la caméra", pressed: !camera, disabled: busy, action: () => setCamera((c) => !c) },
          ]}
        />
      </div>
      {asking && !busy && (
        <span className="absolute inset-x-0 top-3 mx-auto w-fit max-w-[90%] rounded-full border border-border bg-surface/90 px-3 py-1 text-center text-xs text-fg-secondary backdrop-blur" role="status">
          Autorisez {camera ? "la caméra" : "le micro"} dans la fenêtre du navigateur
        </span>
      )}
      {busy && (
        <div className="absolute inset-0 grid place-items-center bg-surface/70 backdrop-blur-sm" role="status">
          <span className="flex flex-col items-center gap-2 text-sm font-medium text-fg">
            <LoaderCircle className="size-7 animate-spin text-success" aria-hidden />
            Connexion à la réunion…
          </span>
        </div>
      )}
    </div>
  );

  return (
    <div className={cn("flex min-h-0 flex-1 gap-4 text-fg", phone ? "flex-col px-4 pb-[calc(1rem+var(--safe-bottom))]" : "items-stretch justify-center p-3")}>
      {phone && (
        <div className="-mx-2 flex h-12 shrink-0 items-center gap-1">
          <button type="button" onClick={onCancel} aria-label="Ne pas rejoindre" title="Fermer" className="focus-ring grid size-10 place-items-center rounded-full text-fg-secondary transition-colors hover:bg-surface-hover hover:text-fg">
            <X className="size-5" aria-hidden />
          </button>
          <p className="min-w-0 flex-1 truncate font-medium">{title}</p>
        </div>
      )}
      {preview}
      <div className={cn("flex shrink-0 flex-col gap-3", phone ? "items-stretch" : "w-64 justify-center")}>
        {!phone && (
          <div>
            <p className="truncate font-medium">{title}</p>
            <p className="text-sm text-fg-muted">Préparez-vous avant de rejoindre.</p>
          </div>
        )}
        {(problem || note) && (
          <p className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-fg-secondary" role="alert">
            {problem || note}
          </p>
        )}
        <Button variant="primary" size="lg" onClick={join} isLoading={busy} loadingText="Connexion…" disabled={busy} className={cn(JOIN_LOOK, "rounded-full px-8")}>
          {joinLabel}
        </Button>
        <div className={cn("flex items-center gap-1", phone ? "justify-center" : "")}>
          {meetingId !== null && <MeetingLinkButton meetingId={meetingId} />}
          {!phone && (
            <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
              Annuler
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
