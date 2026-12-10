"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { RoomAudioRenderer, RoomContext } from "@livekit/components-react";
import { Room, RoomEvent } from "livekit-client";
import { joinMeeting, leftMeeting, startPlannedMeeting } from "@/app/meeting-actions";

export interface CurrentCall {
  meetingId: number;
  conversationId: number;
  startedAt: string;
}

/** A planned meeting's occurrence: its meeting opens when the first member joins. */
export interface PlannedOccurrence {
  eventId: number;
  occurrence: string;
}

/** The meeting being prepared: a live one, or a planned one not opened yet (meetingId null). */
export interface Preparing {
  meetingId: number | null;
  conversationId: number;
  plan?: PlannedOccurrence;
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
  /** The meeting being prepared (PreJoin, drawn in its conversation), before joining. */
  preparing: Preparing | null;
  prepare: (target: Preparing) => void;
  /** Joins the meeting prepared, opening a planned one first. */
  joinPrepared: (choice: JoinChoice) => Promise<void>;
  /** Not joining after all: a meeting nobody is in ends (one just started and dropped). */
  cancelPrepare: () => void;
  /** « Réduire » in the conversation: the floating view stays even there. */
  minimized: boolean;
  setMinimized: (minimized: boolean) => void;
};

const CallContext = createContext<CallState>({ call: null, status: "idle", error: "", deviceError: "", join: async () => {}, leave: () => {}, minimized: false, setMinimized: () => {}, preparing: null, prepare: () => {}, joinPrepared: async () => {}, cancelPrepare: () => {} });

/** This device's call, wherever the app is (CallProvider). */
export const useCall = () => useContext(CallContext);

/**
 * Holds this device's meeting call above the pages (app layout): moving to another page
 * keeps the connection; its conversation draws the call (ConversationCall), other pages its floating view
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
  const [preparing, setPreparing] = useState<CallState["preparing"]>(null);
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

  const prepare = useCallback((target: Preparing) => {
    setPreparing(target);
    setStatus((s) => (s === "failed" ? "idle" : s));
    setError("");
  }, []);

  const cancelPrepare = useCallback(() => {
    if (preparing?.meetingId && current.current?.meetingId !== preparing.meetingId) void leftMeeting(preparing.meetingId).catch(() => null);
    setPreparing(null);
    setStatus((s) => (s === "failed" ? "idle" : s));
  }, [preparing]);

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
      setPreparing(null);
      try {
        await Promise.all([next.localParticipant.setMicrophoneEnabled(choice.mic), next.localParticipant.setCameraEnabled(choice.camera)]);
      } catch {
        setDeviceError("Caméra ou micro refusé : autorisez-les dans les réglages du site (icône à gauche de l’adresse), puis réactivez-les ici.");
      }
    },
    [end]
  );

  const joinPrepared = useCallback(
    async (choice: JoinChoice) => {
      if (!preparing) return;
      let meetingId = preparing.meetingId;
      if (meetingId === null && preparing.plan) {
        setStatus("connecting");
        setError("");
        const res = await startPlannedMeeting(preparing.plan.eventId, preparing.plan.occurrence);
        if (!res.success) {
          setStatus("failed");
          setError(res.error);
          return;
        }
        meetingId = res.data.id;
        setPreparing({ ...preparing, meetingId });
      }
      if (meetingId !== null) await join(meetingId, choice);
    },
    [preparing, join]
  );

  // reloading or closing the tab ends the call: the browser asks first
  useEffect(() => {
    if (!call) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [call]);

  const value = useMemo(
    () => ({ call, status, error, deviceError, join, leave, minimized, setMinimized, preparing, prepare, joinPrepared, cancelPrepare }),
    [call, status, error, deviceError, join, leave, minimized, preparing, prepare, joinPrepared, cancelPrepare]
  );
  return (
    <CallContext value={value}>
      <RoomContext.Provider value={room}>
        {children}
        {room && <RoomAudioRenderer />}
      </RoomContext.Provider>
    </CallContext>
  );
}
