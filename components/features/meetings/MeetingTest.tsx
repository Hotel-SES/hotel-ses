"use client";

import { useState } from "react";
import { LiveKitRoom, VideoConference } from "@livekit/components-react";
import "@livekit/components-styles";
import { Button } from "@/components/ui/button";
import { joinTestMeeting } from "@/app/meeting-actions";

/** The test room: join, and LiveKit's ready-made call screen until ours is built. */
export function MeetingTest() {
  const [pass, setPass] = useState<{ url: string; token: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const join = async () => {
    setBusy(true);
    setError("");
    const res = await joinTestMeeting();
    setBusy(false);
    if (res.success) setPass(res.data);
    else setError(res.error);
  };

  if (pass)
    return (
      <div data-lk-theme="default" className="h-[calc(100dvh-4rem)] overflow-hidden rounded-lg">
        <LiveKitRoom serverUrl={pass.url} token={pass.token} connect video audio onDisconnected={() => setPass(null)} onError={(e) => setError(e.message)} className="h-full">
          <VideoConference />
        </LiveKitRoom>
      </div>
    );

  return (
    <div className="mx-auto flex max-w-md flex-col gap-4 p-6">
      <h1 className="text-xl font-semibold text-fg">Essai de réunion</h1>
      <p className="text-sm text-fg-secondary">Une salle commune pour essayer l’appel vidéo entre deux téléphones : ouvrez cette page sur chacun, puis rejoignez.</p>
      <Button onClick={() => void join()} disabled={busy}>
        {busy ? "Connexion…" : "Rejoindre l’essai"}
      </Button>
      {error && <p className="text-sm text-danger">{error}</p>}
    </div>
  );
}
