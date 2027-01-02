"use client";

import { ArrowRight } from "lucide-react";
import type { HotelRoom } from "@/utils/roomsData";
import { Card, CardGrid, Section } from "@/components/features/PageParts";
import { ToneBadge } from "@/components/features/StatusBadges";
import { Button } from "@/components/ui/button";
import { formatIncidentDate } from "@/lib/format";
import type { RoomMove } from "@/lib/room-moves";
import { CLEANING_ACTION, CLEANING_LABEL, CLEANING_TONE, NEXT_CLEANING } from "@/lib/rooms";

export function VacatedRooms({ rooms, moves, pending, onClean, onReport }: { rooms: readonly HotelRoom[]; moves: ReadonlyMap<number, RoomMove>; pending: boolean; onClean: (room: HotelRoom) => void; onReport?: (room: HotelRoom) => void }) {
  const moved = rooms.flatMap((room) => {
    const move = moves.get(room.id);
    return move ? [{ room, move }] : [];
  });
  if (!moved.length) return null;
  return (
    <Section title="Chambres délogées" count={moved.length}>
      <CardGrid>
        {moved.map(({ room, move }) => {
          const at = formatIncidentDate(move.moved_at);
          return (
            <Card
              key={room.id}
              footer={
                <div className="flex gap-2">
                  <Button variant="primary" size="lg" className="flex-1 justify-center px-3" disabled={pending} onClick={() => onClean(room)}>
                    {CLEANING_ACTION[NEXT_CLEANING[room.cleaning_status]]}
                  </Button>
                  {onReport && (
                    <Button variant="outline" size="lg" className="justify-center px-3 text-sm" aria-label={`Nouvelle intervention, chambre ${room.room_number}`} onClick={() => onReport(room)}>
                      Intervention
                    </Button>
                  )}
                </div>
              }
            >
              <span className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-3xl font-semibold leading-none tabular-nums tracking-tight">
                  <span className="sr-only">Chambre</span>
                  {room.room_number}
                  <ArrowRight className="size-5 text-fg-muted" aria-hidden />
                  <span className="sr-only">vers la</span>
                  <span className="text-fg-secondary">{move.to.room_number}</span>
                </span>
                <ToneBadge tone={CLEANING_TONE[room.cleaning_status]}>{CLEANING_LABEL[room.cleaning_status]}</ToneBadge>
              </span>
              <span className="mt-2 block break-words text-sm font-medium">
                <span className="font-normal text-fg-muted">Cause : </span>
                {move.cause}
              </span>
              <span className="mt-1 block text-sm text-fg-muted">{["Utilisée", move.moved_by?.full_name, `${at.relative.toLowerCase()}, ${at.time}`].filter(Boolean).join(" · ")}</span>
            </Card>
          );
        })}
      </CardGrid>
    </Section>
  );
}
