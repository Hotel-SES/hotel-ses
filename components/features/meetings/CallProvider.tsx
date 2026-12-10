"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { RoomAudioRenderer, RoomContext } from "@livekit/components-react";
import { Room, RoomEvent } from "livekit-client";
import { joinMeeting, leftMeeting } from "@/app/meeting-actions";

export interface CurrentCall {
  meetingId: number;
  conversationId: number;
  startedAt: string;
}

/** What one comes in with, chosen before joining (PreJoin). */
export interface JoinChoice {
  mic: boolean;
  camera: boolean;
}

type CallState = {
  call: CurrentCall | null;
  /** Connecting, in, leaving (the server ends it when one was the last), or why it failed. */
  status: "idle" | "connecting" | "connected" | "leaving" | "failed";
  error: string;
  /** Camera or microphone refused: still in the call, without them. */
  deviceError: string;
  join: (meetingId: number, choice?: JoinChoice) => Promise<void>;
  leave: () => void;
  /** « Réduire » in the conversation: the floating view stays even there. */
  minimized: boolean;
  setMinimized: (minimized: boolean) => void;
};

const CallContext = createContext<CallState>({ call: null, status: "idle", error: "", deviceError: "", join: async () => {}, leave: () => {}, minimized: false, setMinimized: () => {} });

/** This device's call, wherever the app is (CallProvider). */
export const useCall = () => useContext(CallContext);

/**
 * Holds this device's meeting call above the pages (app layout): moving to another page
 * keeps the connection; /meetings/<id> draws the call, other pages its floating view
 * (MiniCall). Always the same element tree, in a call or not, so nothing else remounts.
 * The others are heard on every page (RoomAudioRenderer).
 */
export function CallProvider({ children }: { children: ReactNode }) {
  const [room, setRoom] = useState<Room | undefined>(undefined);
  const [call, setCall] = useState<CurrentCall | null>(null);
  const [status, setStatus] = useState<CallState["status"]>("idle");
  const [error, setError] = useState("");
  const [deviceError, setDeviceError] = useState("");
  const [minimized, setMinimized] = useState(false);
  const current = useRef<{ room: Room; meetingId: number } | null>(null);

  const end = useCallback(async (meetingId: number) => {
    current.current = null;
    setRoom(undefined);
    setCall(null);
    setStatus("leaving");
    setDeviceError("");
    await leftMeeting(meetingId).catch(() => null);
    if (current.current === null) setStatus("idle");
  }, []);

  const leave = useCallback(() => {
    const c = current.current;
    if (!c) return;
    // Disconnected (below) cleans up
    void c.room.disconnect();
  }, []);

  const join = useCallback(
    async (meetingId: number, choice: JoinChoice = { mic: true, camera: false }) => {
      if (current.current?.meetingId === meetingId) return;
      if (current.current) {
        const previous = current.current;
        current.current = null;
        await previous.room.disconnect();
      }
      setStatus("connecting");
      setMinimized(false);
      setError("");
      setDeviceError("");
      const res = await joinMeeting(meetingId);
      if (!res.success) {
        setStatus("failed");
        setError(res.error);
        return;
      }
      const next = new Room({ adaptiveStream: true, dynacast: true });
      current.current = { room: next, meetingId };
      next.on(RoomEvent.Disconnected, () => {
        if (current.current?.room === next) void end(meetingId);
      });
      try {
        await next.connect(res.data.url, res.data.token);
      } catch {
        current.current = null;
        setStatus("failed");
        setError("Impossible de rejoindre la réunion : vérifiez la connexion, puis réessayez.");
        return;
      }
      setRoom(next);
      setCall({ meetingId, conversationId: res.data.conversationId, startedAt: res.data.startedAt });
      setStatus("connected");
      try {
        await Promise.all([next.localParticipant.setMicrophoneEnabled(choice.mic), next.localParticipant.setCameraEnabled(choice.camera)]);
      } catch {
        setDeviceError("Caméra ou micro refusé : autorisez-les dans les réglages du site (icône à gauche de l’adresse), puis réactivez-les ici.");
      }
    },
    [end]
  );

  // reloading or closing the tab ends the call: the browser asks first
  useEffect(() => {
    if (!call) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [call]);

  const value = useMemo(() => ({ call, status, error, deviceError, join, leave, minimized, setMinimized }), [call, status, error, deviceError, join, leave, minimized]);
  return (
    <CallContext value={value}>
      <RoomContext.Provider value={room}>
        {children}
        {room && <RoomAudioRenderer />}
      </RoomContext.Provider>
    </CallContext>
  );
}
