"use client";

import { useState } from "react";
import type { HotelRoom } from "@/utils/roomsData";
import { Card, CardGrid, Section } from "@/components/features/PageParts";
import { ToneBadge } from "@/components/features/StatusBadges";
import { Button } from "@/components/ui/button";

/** The rooms out of service: the repaired ones first, to check and put back. */
export function OutOfServiceRooms({ rooms, underRepair, pending, onReturn }: { rooms: readonly HotelRoom[]; /** Rooms with an intervention still open. */ underRepair: ReadonlySet<number>; pending: boolean; onReturn: (room: HotelRoom) => void }) {
  /** Not repaired yet: « Remettre en service » asks for a second click. */
  const [confirming, setConfirming] = useState<number | null>(null);
  if (!rooms.length) return null;
  const sorted = [...rooms].sort((a, b) => Number(underRepair.has(a.id)) - Number(underRepair.has(b.id)));
  return (
    <Section title="Hors service" count={rooms.length}>
      <CardGrid>
        {sorted.map((room) => {
          const repairing = underRepair.has(room.id);
          const ask = repairing && confirming !== room.id;
          return (
            <Card
              key={room.id}
              footer={
                <Button variant={ask ? "outline" : "primary"} size="lg" className="w-full justify-center" disabled={pending} onClick={() => (ask ? setConfirming(room.id) : onReturn(room))}>
                  {repairing && !ask ? "Confirmer : pas encore réparée" : "Remettre en service"}
                </Button>
              }
            >
              <span className="flex items-center justify-between gap-2">
                <span className="text-3xl font-semibold leading-none tabular-nums tracking-tight">{room.room_number}</span>
                <ToneBadge tone={repairing ? "warning" : "success"}>{repairing ? "En réparation" : "Réparée, à contrôler"}</ToneBadge>
              </span>
              <span className="mt-2 block font-medium">{room.out_of_service_reason}</span>
            </Card>
          );
        })}
      </CardGrid>
    </Section>
  );
}
