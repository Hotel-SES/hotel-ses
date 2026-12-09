"use client";

import { useEffect, useRef, useState } from "react";
import { LoaderCircle, Mic, Pause, Play, SendHorizontal, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { SpringSelect } from "@/components/ui/spring-select";
import { VOICE_WAVEFORM_BARS } from "@/lib/voice";

// what the browser records in: Opus in WebM (Chrome, Firefox, Android), AAC in MP4 (Safari, iPhone)
const FORMATS = [
  { mime: "audio/webm;codecs=opus", ext: "webm" },
  { mime: "audio/mp4", ext: "m4a" },
  { mime: "audio/ogg;codecs=opus", ext: "ogg" },
];
// loudness (RMS of the signal, 0..1) under which nothing was heard: a muted or wrong microphone
const SILENT = 0.01;
const LIVE_BARS = 36;
// the microphone chosen on this device, when it is not the system's default
const MIC_KEY = "voice-note-microphone";
const CLEAN = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };

/**
 * The microphone chosen here before, else the system's default one. Asked for by name:
 * left to itself a browser may hand over another input, such as « Stereo Mix », which
 * records what the computer plays and not the voice.
 */
async function openMicrophone(): Promise<MediaStream> {
  const saved = localStorage.getItem(MIC_KEY);
  if (saved) {
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: { ...CLEAN, deviceId: { exact: saved } } });
    } catch (error) {
      // that microphone is gone (unplugged headset): back to the default one
      if (!(error instanceof DOMException) || (error.name !== "OverconstrainedError" && error.name !== "NotFoundError")) throw error;
      localStorage.removeItem(MIC_KEY);
    }
  }
  return navigator.mediaDevices.getUserMedia({ audio: { ...CLEAN, deviceId: { ideal: "default" } } });
}

/** "0:42" */
export const clock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Loudness samples taken while recording, made into VOICE_WAVEFORM_BARS bars of 0..100. */
function toWaveform(levels: number[]): number[] {
  if (!levels.length) return [];
  const per = levels.length / VOICE_WAVEFORM_BARS;
  const bars = Array.from({ length: VOICE_WAVEFORM_BARS }, (_, i) => {
    const slice = levels.slice(Math.floor(i * per), Math.max(Math.floor((i + 1) * per), Math.floor(i * per) + 1));
    return slice.reduce((a, b) => a + b, 0) / slice.length;
  });
  const top = Math.max(...bars, SILENT);
  return bars.map((b) => Math.round(Math.min(b / top, 1) * 100));
}

/** Bars of a waveform (0..100 each); those before `played` (0..1) stand out. */
function Bars({ bars, played = 0, className }: { bars: readonly number[]; played?: number; className?: string }) {
  return (
    <span className={cn("flex h-7 min-w-0 items-center gap-[2px] overflow-hidden", className)} aria-hidden>
      {bars.map((b, i) => (
        <span key={i} className={cn("min-w-px max-w-[3px] flex-1 rounded-full bg-current transition-opacity", i / bars.length < played ? "opacity-100" : "opacity-35")} style={{ height: `${Math.max(12, b)}%` }} />
      ))}
    </span>
  );
}

export interface VoiceRecording {
  file: File;
  durationMs: number;
  /** VOICE_WAVEFORM_BARS bars of 0..100, measured while recording. */
  waveform: number[];
}

/**
 * A voice note recorder: a microphone button, then, while recording, a bar laid over
 * its positioned parent (the composer) with the sound as it comes, the time, a bin and
 * « Envoyer ». The browser asks for the microphone the first time. Nothing heard
 * (a muted or wrong microphone): it says so and hands nothing back. Stops by itself
 * at `maxSeconds`; shorter than `minMs` is dropped.
 */
export function VoiceRecorder({
  onRecorded,
  onError,
  maxSeconds = 300,
  minMs = 700,
  className,
}: {
  onRecorded: (recording: VoiceRecording) => void;
  onError: (message: string) => void;
  maxSeconds?: number;
  minMs?: number;
  /** The microphone button's size and spacing. */
  className?: string;
}) {
  const [state, setState] = useState<"idle" | "asking" | "recording">("idle");
  const [elapsed, setElapsed] = useState(0);
  const [live, setLive] = useState<number[]>([]);
  const [heard, setHeard] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const levels = useRef<number[]>([]);
  const loud = useRef(0);
  const keep = useRef(false);
  const startedAt = useRef(0);
  const frame = useRef(0);
  const restart = useRef(false);
  const [mics, setMics] = useState<{ value: string; label: string }[]>([]);
  const [mic, setMic] = useState("");

  const release = () => {
    cancelAnimationFrame(frame.current);
    recorder.current?.stream.getTracks().forEach((t) => t.stop());
    void audio.current?.close().catch(() => {});
    audio.current = null;
  };
  useEffect(
    () => () => {
      keep.current = false;
      if (recorder.current?.state === "recording") recorder.current.stop();
      release();
    },
    []
  );

  const finish = (send: boolean) => {
    keep.current = send;
    if (recorder.current?.state === "recording") recorder.current.stop();
  };

  const start = async () => {
    const format = typeof MediaRecorder === "undefined" ? undefined : FORMATS.find((f) => MediaRecorder.isTypeSupported(f.mime));
    if (!format || !navigator.mediaDevices?.getUserMedia) return onError("Ce navigateur n’enregistre pas le son.");
    setState("asking");
    let stream: MediaStream;
    try {
      stream = await openMicrophone();
    } catch (error) {
      setState("idle");
      const name = error instanceof DOMException ? error.name : "";
      return onError(name === "NotFoundError" ? "Aucun micro trouvé sur cet appareil." : "Le micro n’est pas autorisé. Autorisez-le dans les réglages du navigateur.");
    }

    // the microphones there are (their names show once one is allowed), and the one in use
    setMic(stream.getAudioTracks()[0]?.getSettings().deviceId ?? "");
    void navigator.mediaDevices.enumerateDevices().then((all) =>
      setMics(all.filter((d) => d.kind === "audioinput" && d.deviceId && d.deviceId !== "communications").map((d, i) => ({ value: d.deviceId, label: d.label || `Micro ${i + 1}` })))
    );

    // the sound as it comes: for the bar on screen, the stored waveform, and to know whether anything was heard
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(stream).connect(analyser);
    audio.current = context;
    const samples = new Float32Array(analyser.fftSize);
    levels.current = [];
    loud.current = 0;
    setHeard(false);
    setLive([]);
    let lastBar = 0;
    const listen = () => {
      analyser.getFloatTimeDomainData(samples);
      const rms = Math.sqrt(samples.reduce((a, v) => a + v * v, 0) / samples.length);
      levels.current.push(rms);
      if (rms > loud.current) loud.current = rms;
      const now = Date.now();
      if (now - lastBar > 90) {
        lastBar = now;
        const level = Math.round(Math.min(rms * 6, 1) * 100);
        setLive((l) => [...l.slice(-(LIVE_BARS - 1)), level]);
        setElapsed(now - startedAt.current);
        if (loud.current >= SILENT) setHeard(true);
        if (now - startedAt.current >= maxSeconds * 1000) return finish(true);
      }
      frame.current = requestAnimationFrame(listen);
    };

    const chunks: Blob[] = [];
    const rec = new MediaRecorder(stream, { mimeType: format.mime });
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      const durationMs = Math.min(Date.now() - startedAt.current, maxSeconds * 1000);
      release();
      setState("idle");
      setElapsed(0);
      // another microphone was chosen: this take is dropped, a new one starts with it
      if (restart.current) {
        restart.current = false;
        return void start();
      }
      if (!keep.current) return;
      if (loud.current < SILENT) return onError("Aucun son capté : vérifiez que le bon micro est choisi et qu’il n’est pas coupé. Rien n’a été envoyé.");
      if (durationMs < minMs) return onError("Message vocal trop court.");
      onRecorded({ file: new File(chunks, `message-vocal.${format.ext}`, { type: format.mime.split(";")[0] }), durationMs, waveform: toWaveform(levels.current) });
    };
    recorder.current = rec;
    startedAt.current = Date.now();
    rec.start(1000);
    setElapsed(0);
    setState("recording");
    frame.current = requestAnimationFrame(listen);
  };

  const silentNow = state === "recording" && !heard && elapsed > 1500;
  const switchTo = (deviceId: string) => {
    if (deviceId === "default") localStorage.removeItem(MIC_KEY);
    else localStorage.setItem(MIC_KEY, deviceId);
    restart.current = true;
    finish(false);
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
        <div className="absolute inset-0 z-10 flex items-center gap-2 bg-surface px-2 md:px-4">
          <button type="button" onClick={() => finish(false)} aria-label="Supprimer l’enregistrement" title="Supprimer" className="focus-ring grid size-11 shrink-0 place-items-center rounded-full text-fg-secondary transition-colors hover:bg-danger-subtle hover:text-danger [&>svg]:size-5">
            <Trash2 aria-hidden />
          </button>
          <div className="flex h-12 min-w-0 flex-1 items-center gap-3 rounded-full bg-surface-raised px-4" role="status" aria-live="polite">
            <span className="size-2.5 shrink-0 animate-pulse rounded-full bg-danger motion-reduce:animate-none" aria-hidden />
            <span className="w-10 shrink-0 text-sm tabular-nums text-fg">{clock(elapsed)}</span>
            {silentNow ? (
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <span className="min-w-0 truncate text-sm text-danger">Aucun son capté</span>
                {mics.length > 1 && (
                  <SpringSelect size="sm" options={mics} value={mic} onChange={switchTo} aria-label="Changer de micro" placeholder="Changer de micro" className="ml-auto min-w-0 max-w-48" />
                )}
              </span>
            ) : (
              <Bars bars={[...Array(Math.max(LIVE_BARS - live.length, 0)).fill(0), ...live]} played={1} className="min-w-0 flex-1 justify-end overflow-hidden text-fg" />
            )}
          </div>
          <button type="button" onClick={() => finish(true)} aria-label="Envoyer le message vocal" title="Envoyer" className="focus-ring grid size-11 shrink-0 place-items-center rounded-full bg-brand text-brand-foreground transition-colors hover:bg-brand-hover [&>svg]:size-5">
            <SendHorizontal aria-hidden />
          </button>
        </div>
      )}
    </>
  );
}

/**
 * A voice note: play / pause, its waveform (tap to go there), its length. Colours follow
 * the text colour around it (a bubble). `source` gives the audio's address on the first
 * play; without it (still being sent) the note only shows, with `status` instead of its length.
 */
export function VoicePlayer({
  source,
  durationMs,
  waveform,
  status,
}: {
  source?: () => Promise<string | null>;
  durationMs: number | null;
  waveform: readonly number[] | null;
  status?: string;
}) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [at, setAt] = useState(0);
  const total = durationMs ?? 0;
  const bars = waveform?.length ? waveform : Array<number>(VOICE_WAVEFORM_BARS).fill(20);

  useEffect(() => () => audio.current?.pause(), []);

  const open = async () => {
    if (audio.current || !source) return audio.current;
    setLoading(true);
    const url = await source().catch(() => null);
    if (!url) {
      setLoading(false);
      setFailed(true);
      return null;
    }
    const a = new Audio(url);
    a.ontimeupdate = () => setAt(a.currentTime * 1000);
    a.onplaying = () => {
      setLoading(false);
      setPlaying(true);
    };
    a.onpause = () => setPlaying(false);
    a.onended = () => {
      setPlaying(false);
      setAt(0);
    };
    a.onerror = () => {
      setLoading(false);
      setFailed(true);
    };
    audio.current = a;
    return a;
  };
  const toggle = async () => {
    const a = await open();
    if (!a) return;
    if (playing) a.pause();
    else void a.play().catch(() => setLoading(false));
  };
  const seek = async (fraction: number) => {
    const a = await open();
    if (!a || !total) return;
    a.currentTime = (fraction * total) / 1000;
    setAt(fraction * total);
    if (!playing) void a.play().catch(() => setLoading(false));
  };

  const still = !source;
  return (
    <div className="flex w-64 max-w-full items-center gap-3 py-1" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={() => void toggle()}
        disabled={failed || still}
        aria-label={playing ? "Pause" : "Écouter le message vocal"}
        className="focus-ring grid size-10 shrink-0 place-items-center rounded-full bg-current/15 transition-opacity hover:opacity-85 disabled:opacity-50 [&>svg]:size-[18px]"
      >
        {loading ? <LoaderCircle className="animate-spin" aria-hidden /> : playing ? <Pause className="fill-current" aria-hidden /> : <Play className="translate-x-px fill-current" aria-hidden />}
      </button>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <button
          type="button"
          disabled={failed || still || !total}
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            void seek(Math.min(Math.max((e.clientX - box.left) / box.width, 0), 1));
          }}
          aria-label="Aller à cet endroit du message vocal"
          className="block w-full cursor-pointer disabled:cursor-default"
        >
          <Bars bars={bars} played={total ? at / total : 0} className="justify-between" />
        </button>
        <span className="text-[11px] tabular-nums opacity-70">{failed ? "Impossible de lire ce message" : status ?? clock(playing || at ? at : total)}</span>
      </span>
    </div>
  );
}
