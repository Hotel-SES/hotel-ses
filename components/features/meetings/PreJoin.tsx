"use client";

import { useEffect, useRef, useState } from "react";
import { Link2, Mic, MicOff, Video, VideoOff } from "lucide-react";
import { useFlash } from "@/components/app/notice";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { FloatingDock } from "@/components/ui/floating-dock";
import { avatarSrc } from "@/lib/avatar";
import { cn } from "@/lib/utils";
import { JOIN_LOOK } from "./CallParts";
import type { JoinChoice } from "./CallProvider";

const REFUSED = "Accès refusé : autorisez-le dans les réglages du site (icône à gauche de l’adresse).";

/** « Copier le lien » of a meeting: the phone's share sheet where there is one, else the clipboard. */
export function MeetingLinkButton({ meetingId, className }: { meetingId: number; className?: string }) {
  const flash = useFlash();
  const copy = async () => {
    const url = `${window.location.origin}/meetings/${meetingId}`;
    if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
      await navigator.share({ title: "Réunion · Hotel SES", url }).catch(() => null);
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
  onJoin,
}: {
  meetingId: number;
  title: string;
  me: { name: string; username: string };
  note?: string;
  joinLabel: string;
  busy: boolean;
  onJoin: (choice: JoinChoice) => void;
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

  // the preview lets go of the devices when this screen leaves (the cleanup above)
  const join = () => onJoin({ mic, camera });

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-5 overflow-auto bg-bg px-4 py-6 pt-[calc(var(--safe-top)+1.5rem)] text-fg">
      <div className="text-center">
        <p className="text-lg font-medium">{title}</p>
        <p className="text-sm text-fg-muted">Préparez-vous avant de rejoindre.</p>
      </div>

      <div className="relative grid aspect-video w-full max-w-xl place-items-center overflow-hidden rounded-2xl border border-border bg-surface-raised">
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
              { id: "mic", icon: mic ? <Mic aria-hidden /> : <MicOff aria-hidden />, label: mic ? "Couper le micro" : "Activer le micro", pressed: !mic, action: () => setMic((m) => !m) },
              { id: "camera", icon: camera ? <Video aria-hidden /> : <VideoOff aria-hidden />, label: camera ? "Couper la caméra" : "Activer la caméra", pressed: !camera, action: () => setCamera((c) => !c) },
            ]}
          />
        </div>
      </div>

      {(problem || note) && (
        <p className="max-w-xl rounded-lg border border-border bg-surface px-3 py-2 text-center text-sm text-fg-secondary" role="alert">
          {problem || note}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button variant="primary" size="lg" onClick={join} isLoading={busy} disabled={busy} className={cn(JOIN_LOOK, "rounded-full px-8")}>
          {joinLabel}
        </Button>
        <MeetingLinkButton meetingId={meetingId} />
      </div>
    </div>
  );
}
