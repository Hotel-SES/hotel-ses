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

export interface PlannedOccurrence {
  eventId: number;
  occurrence: string;
}

export interface Preparing {
  meetingId: number | null;
  conversationId: number;
  plan?: PlannedOccurrence;
}

export interface JoinChoice {
  mic: boolean;
  camera: boolean;
}

type CallState = {
  call: CurrentCall | null;
  status: "idle" | "connecting" | "connected" | "leaving" | "failed";
  error: string;
  deviceError: string;
  join: (meetingId: number, choice?: JoinChoice) => Promise<void>;
  leave: () => void;
  preparing: Preparing | null;
  prepare: (target: Preparing) => void;
  joinPrepared: (choice: JoinChoice) => Promise<void>;
  cancelPrepare: () => void;
  minimized: boolean;
  setMinimized: (minimized: boolean) => void;
};

const CallContext = createContext<CallState>({ call: null, status: "idle", error: "", deviceError: "", join: async () => {}, leave: () => {}, minimized: false, setMinimized: () => {}, preparing: null, prepare: () => {}, joinPrepared: async () => {}, cancelPrepare: () => {} });

export const useCall = () => useContext(CallContext);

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
