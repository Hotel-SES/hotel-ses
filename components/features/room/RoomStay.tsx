"use client";

import { useState } from "react";
import { ArrowRightLeft, LogIn, LogOut, Minus, Plus } from "lucide-react";
import type { HotelRoom } from "@/utils/roomsData";
import { Line, Lines, Section } from "@/components/features/PageParts";
import { ToneBadge } from "@/components/features/StatusBadges";
import { Button } from "@/components/ui/button";
import type { RoomControls } from "@/hooks/useRoomControls";
import { formatIncidentDate, plural } from "@/lib/format";
import type { RoomMove } from "@/lib/room-moves";
import { CLEANING_ACTION, CLEANING_LABEL, NEXT_CLEANING, isOutOfService, nextStay } from "@/lib/rooms";

export function RoomStay({ room, controls, movedFrom, onMove, onTakeOut }: { room: HotelRoom; controls: RoomControls; movedFrom?: RoomMove | null; onMove?: () => void; onTakeOut?: () => void }) {
  const { pending, onStay, onHeadcount, onClean, onReturn } = controls;
  const out = isOutOfService(room);
  const [counting, setCounting] = useState(false);
  const adults = room.adult_count ?? 0;
  const children = room.child_count ?? 0;
  const next = nextStay(room);
  const editable = room.is_occupied && onHeadcount !== undefined;
  return (
    <Section title="Séjour">
      <Lines>
        {out && (
          <Line
            title={<ToneBadge tone="danger">Hors service</ToneBadge>}
            detail={room.out_of_service_reason}
            action={
              onReturn && (
                <Button variant="outline" size="touch" disabled={pending} onClick={() => onReturn(room)}>
                  Remettre en service
                </Button>
              )
            }
          />
        )}
        <Line
          title={room.is_occupied ? "Occupée" : "Libre"}
          detail={room.is_occupied ? `${plural(adults, "adulte")}, ${plural(children, "enfant")}` : "Aucun client"}
          onClick={editable ? () => setCounting((open) => !open) : undefined}
          expanded={editable ? counting : undefined}
          action={
            onStay &&
            (room.is_occupied || !out) && (
              <span className="flex gap-1.5">
                {room.is_occupied && onMove && (
                  <Button variant="outline" size="touch" disabled={pending} onClick={onMove} leftIcon={<ArrowRightLeft className="size-4" aria-hidden />}>
                    Déloger
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="touch"
                  disabled={pending}
                  onClick={() => onStay(room, next)}
                  aria-label={room.is_occupied ? "Enregistrer le départ" : "Enregistrer l’arrivée"}
                  leftIcon={room.is_occupied ? <LogOut className="size-4" aria-hidden /> : <LogIn className="size-4" aria-hidden />}
                >
                  {room.is_occupied ? "Départ" : "Arrivée"}
                </Button>
              </span>
            )
          }
        />
        {editable && counting && (
          <li className="flex flex-col gap-1 px-1 py-2">
            <GuestStepper label="Adultes" value={adults} min={1} disabled={pending} onChange={(n) => onHeadcount(room, n, children)} />
            <GuestStepper label="Enfants" value={children} min={0} disabled={pending} onChange={(n) => onHeadcount(room, adults, n)} />
          </li>
        )}
        {room.is_occupied && movedFrom && (
          <Line
            href={`/rooms/${movedFrom.from.room_number}`}
            chevron
            title={`Vient de la ${movedFrom.from.room_number}`}
            detail={
              <>
                <span className="block break-words">{movedFrom.cause}</span>
                <span className="block">{[`${formatIncidentDate(movedFrom.moved_at).formatted}, ${formatIncidentDate(movedFrom.moved_at).time}`, movedFrom.moved_by?.full_name].filter(Boolean).join(" · ")}</span>
              </>
            }
          />
        )}
        <Line
          title={CLEANING_LABEL[room.cleaning_status]}
          detail="Ménage"
          action={
            onClean && (
              <Button variant="outline" size="touch" disabled={pending} onClick={() => onClean(room)}>
                {CLEANING_ACTION[NEXT_CLEANING[room.cleaning_status]]}
              </Button>
            )
          }
        />
        {!out && onTakeOut && (
          <Line
            title="En service"
            detail="Peut recevoir un client"
            action={
              <Button variant="outline" size="touch" disabled={pending} onClick={onTakeOut}>
                Mettre hors service
              </Button>
            }
          />
        )}
      </Lines>
    </Section>
  );
}

function GuestStepper({ label, value, min, disabled, onChange }: { label: string; value: number; min: number; disabled: boolean; onChange: (value: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm text-fg-secondary">{label}</span>
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="touch" aria-label={`${label} : un de moins`} disabled={disabled || value <= min} onClick={() => onChange(value - 1)}>
          <Minus className="size-4" aria-hidden />
        </Button>
        <span className="w-6 text-center text-sm font-semibold tabular-nums" aria-live="polite">
          {value}
        </span>
        <Button variant="ghost" size="touch" aria-label={`${label} : un de plus`} disabled={disabled || value >= 9} onClick={() => onChange(value + 1)}>
          <Plus className="size-4" aria-hidden />
        </Button>
      </div>
    </div>
  );
}
