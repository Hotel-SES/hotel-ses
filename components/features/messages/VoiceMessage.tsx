"use client";

import { useEffect, useRef, useState } from "react";
import { LoaderCircle, Mic, Pause, Play, SendHorizontal, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { VOICE_MAX_SECONDS, VOICE_MIN_MS } from "@/lib/messages";
import { voiceLink } from "@/app/message-actions";

// what the browser records in: Opus in WebM (Chrome, Firefox, Android), AAC in MP4 (Safari, iPhone)
const FORMATS = [
  { mime: "audio/webm;codecs=opus", ext: "webm" },
  { mime: "audio/mp4", ext: "m4a" },
  { mime: "audio/ogg;codecs=opus", ext: "ogg" },
];

/** "0:42" */
export const clock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/**
 * The microphone of the composer. A tap records (the browser asks for the microphone
 * the first time); while recording, a bar covers the composer with the time, « Supprimer »
 * and « Envoyer ». Stops by itself at VOICE_MAX_SECONDS.
 */
export function VoiceRecorder({ onSend, onError, className }: { onSend: (file: File, durationMs: number) => void; onError: (message: string) => void; className?: string }) {
  const [state, setState] = useState<"idle" | "asking" | "recording">("idle");
  const [elapsed, setElapsed] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const keep = useRef(false);
  const startedAt = useRef(0);

  const stopTracks = () => recorder.current?.stream.getTracks().forEach((t) => t.stop());
  useEffect(() => () => {
    keep.current = false;
    if (recorder.current?.state === "recording") recorder.current.stop();
    stopTracks();
  }, []);

  useEffect(() => {
    if (state !== "recording") return;
    const tick = setInterval(() => {
      const ms = Date.now() - startedAt.current;
      setElapsed(ms);
      if (ms >= VOICE_MAX_SECONDS * 1000) finish(true);
    }, 250);
    return () => clearInterval(tick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const start = async () => {
    const format = typeof MediaRecorder === "undefined" ? undefined : FORMATS.find((f) => MediaRecorder.isTypeSupported(f.mime));
    if (!format || !navigator.mediaDevices?.getUserMedia) return onError("Ce navigateur n’enregistre pas le son.");
    setState("asking");
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setState("idle");
      return onError("Le micro n’est pas autorisé. Autorisez-le dans les réglages du navigateur.");
    }
    const chunks: Blob[] = [];
    const rec = new MediaRecorder(stream, { mimeType: format.mime });
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      const durationMs = Math.min(Date.now() - startedAt.current, VOICE_MAX_SECONDS * 1000);
      setState("idle");
      setElapsed(0);
      if (!keep.current) return;
      if (durationMs < VOICE_MIN_MS) return onError("Message vocal trop court.");
      const type = format.mime.split(";")[0];
      onSend(new File(chunks, `message-vocal.${format.ext}`, { type }), durationMs);
    };
    recorder.current = rec;
    startedAt.current = Date.now();
    rec.start(1000);
    setElapsed(0);
    setState("recording");
  };

  const finish = (send: boolean) => {
    keep.current = send;
    if (recorder.current?.state === "recording") recorder.current.stop();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void start()}
        disabled={state !== "idle"}
        aria-label="Enregistrer un message vocal"
        title="Message vocal"
        className={cn("focus-ring grid shrink-0 place-items-center rounded-full text-fg-secondary transition-colors hover:text-fg disabled:opacity-60", className)}
      >
        {state === "asking" ? <LoaderCircle className="animate-spin" aria-hidden /> : <Mic aria-hidden />}
      </button>
      {state === "recording" && (
        <div className="absolute inset-0 z-10 flex items-center gap-2 bg-surface px-2 md:px-4" role="status" aria-live="polite">
          <button type="button" onClick={() => finish(false)} aria-label="Supprimer l’enregistrement" title="Supprimer" className="focus-ring grid size-11 shrink-0 place-items-center rounded-full text-fg-secondary hover:bg-danger-subtle hover:text-danger [&>svg]:size-5">
            <Trash2 aria-hidden />
          </button>
          <span className="flex flex-1 items-center gap-2 text-sm text-fg">
            <span className="size-2.5 animate-pulse rounded-full bg-danger motion-reduce:animate-none" aria-hidden />
            <span className="tabular-nums">{clock(elapsed)}</span>
            <span className="truncate text-fg-muted">Enregistrement… {clock(VOICE_MAX_SECONDS * 1000)} au plus</span>
          </span>
          <button type="button" onClick={() => finish(true)} aria-label="Envoyer le message vocal" title="Envoyer" className="focus-ring grid size-11 shrink-0 place-items-center rounded-full text-brand [&>svg]:size-6">
            <SendHorizontal aria-hidden />
          </button>
        </div>
      )}
    </>
  );
}

/** A voice message in the thread: play / pause, where it is, how long. The link is asked for on the first play. */
export function VoicePlayer({ attachmentId, durationMs }: { attachmentId: number; durationMs: number | null }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [at, setAt] = useState(0);
  const total = durationMs ?? 0;

  useEffect(() => () => audio.current?.pause(), []);

  const toggle = async () => {
    if (audio.current) {
      if (playing) audio.current.pause();
      else void audio.current.play();
      return;
    }
    setLoading(true);
    const res = await voiceLink(attachmentId).catch(() => null);
    if (!res?.success) {
      setLoading(false);
      return setFailed(true);
    }
    const a = new Audio(res.data.url);
    a.ontimeupdate = () => setAt(a.currentTime * 1000);
    a.onplay = () => setPlaying(true);
    a.onpause = () => setPlaying(false);
    a.onended = () => {
      setPlaying(false);
      setAt(0);
    };
    a.onerror = () => {
      setLoading(false);
      setFailed(true);
    };
    a.oncanplay = () => setLoading(false);
    audio.current = a;
    void a.play().catch(() => setLoading(false));
  };

  return (
    <div className="flex min-w-56 items-center gap-2.5 py-1" onClick={(e) => e.stopPropagation()}>
      <button type="button" onClick={() => void toggle()} disabled={failed} aria-label={playing ? "Pause" : "Écouter le message vocal"} className="focus-ring grid size-9 shrink-0 place-items-center rounded-full bg-black/15 transition-opacity hover:opacity-85 disabled:opacity-50 [&>svg]:size-4">
        {loading ? <LoaderCircle className="animate-spin" aria-hidden /> : playing ? <Pause aria-hidden /> : <Play aria-hidden />}
      </button>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <input
          type="range"
          min={0}
          max={total || 1}
          step={100}
          value={Math.min(at, total || 1)}
          disabled={!audio.current || !total}
          onChange={(e) => {
            const ms = Number(e.target.value);
            if (audio.current) audio.current.currentTime = ms / 1000;
            setAt(ms);
          }}
          aria-label="Position dans le message vocal"
          className="h-1 w-full cursor-pointer accent-current disabled:cursor-default"
        />
        <span className="text-[11px] tabular-nums text-[var(--chat-meta)]">{failed ? "Impossible de lire ce message" : clock(playing || at ? at : total)}</span>
      </span>
    </div>
  );
}
