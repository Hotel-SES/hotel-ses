"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useCall } from "./CallProvider";
import { PreJoin } from "./PreJoin";

/**
 * A meeting's link (/meetings/<id>), reached from the ring, the line in the conversation
 * or a shared link: the preparation screen (PreJoin). Once in, the call is drawn inside
 * its conversation (ConversationCall), so this page hands over to it.
 */
export function MeetingStage({ meetingId, conversationId, title, me }: { meetingId: number; conversationId: number; title: string; me: { name: string; username: string } }) {
  const { call, status, error, join } = useCall();
  const router = useRouter();
  const here = call?.meetingId === meetingId;
  const busyElsewhere = call !== null && !here;
  const back = `/messages/${conversationId}`;

  useEffect(() => {
    if (here && status === "connected") router.replace(back);
  }, [here, status, router, back]);

  return (
    <PreJoin
      meetingId={meetingId}
      title={title}
      me={me}
      busy={status === "connecting" || here}
      note={busyElsewhere ? "Vous êtes déjà dans une autre réunion : la rejoindre quitte l’autre." : status === "failed" ? error : undefined}
      joinLabel={busyElsewhere ? "Quitter l’autre et rejoindre" : status === "failed" ? "Réessayer" : "Rejoindre"}
      onJoin={(choice) => void join(meetingId, choice)}
    />
  );
}
