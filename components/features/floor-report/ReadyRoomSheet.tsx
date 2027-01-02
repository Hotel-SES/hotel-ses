"use client";

import { useId, useState } from "react";
import { Trash2 } from "lucide-react";
import { ResponsiveSheet, SheetActions } from "@/components/app/ResponsiveSheet";
import { Field, TextInput } from "@/components/features/Forms";
import { ShowMore } from "@/components/features/PageParts";
import { Button } from "@/components/ui/button";
import { findRoom, readyChoices, readyListed, readyRefusal, type FloorReportContent } from "@/lib/floor-report";
import { plural } from "@/lib/format";
import { ROOM_TYPES, type RoomType } from "@/lib/room-types";
import { floorLabel } from "@/lib/rooms";
import { cn } from "@/lib/utils";
import type { HotelRoom } from "@/utils/roomsData";

const PAGE = 12;

export function ReadyRoomSheet({ type, current, rooms, content, onPick, onClose }: { type: RoomType; current: string | null; rooms: readonly HotelRoom[]; content: FloorReportContent; onPick: (number: string | null) => void; onClose: () => void }) {
  const id = useId();
  const [text, setText] = useState(current ?? "");
  const [shown, setShown] = useState(PAGE);
  const { typed, untyped } = readyChoices(rooms, type, content);
  const name = ROOM_TYPES[type];
  const room = findRoom(rooms, text);
  const kept = room !== undefined && room.room_number === current;
  const twice = room && !kept && readyListed(content).has(room.room_number) ? `La ${room.room_number} est déjà dans les chambres prêtes.` : null;
  const problem = !text.trim() || kept ? null : (twice ?? readyRefusal(room, type));
  const matching = (list: HotelRoom[]) => (room || !text.trim() ? list : list.filter((r) => r.room_number.startsWith(text.trim())));
  const offered = [...matching(typed), ...matching(untyped)];

  return (
    <ResponsiveSheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={`${name.label} prête`}
      description={typed.length ? `${plural(typed.length, `${name.label.toLowerCase()} libre et propre`, `${name.many.toLowerCase()} libres et propres`)}` : `Aucune ${name.label.toLowerCase()} libre et propre avec son type indiqué`}
      footer={
        <SheetActions
          onCancel={onClose}
          secondary={
            current && (
              <Button variant="ghost" className="w-full justify-center" onClick={() => onPick(null)} leftIcon={<Trash2 className="size-4 text-danger" aria-hidden />}>
                Retirer la {current}
              </Button>
            )
          }
        >
          <Button className="justify-center" disabled={!room || problem !== null} onClick={() => room && onPick(room.room_number)}>
            {room && !problem ? `Choisir la ${room.room_number}` : "Choisir"}
          </Button>
        </SheetActions>
      }
    >
      <div className="flex flex-col gap-5">
        <Field label="Numéro de chambre" htmlFor={`${id}-room`}>
          <TextInput id={`${id}-room`} inputMode="numeric" autoComplete="off" placeholder="Numéro" value={text} onChange={(e) => setText(e.target.value)} aria-describedby={`${id}-problem`} />
          <p id={`${id}-problem`} aria-live="polite" className="text-sm text-danger">
            {problem}
          </p>
        </Field>
        {offered.length > 0 && (
          <div>
            <h3 className="mb-2 text-sm font-medium text-fg-secondary">Libres et propres</h3>
            <div className="grid grid-cols-3 gap-2">
              {offered.slice(0, shown).map((r) => {
                const active = r.room_number === room?.room_number;
                return (
                  <button
                    key={r.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setText(r.room_number)}
                    className={cn("focus-ring flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-xl border px-1", active ? "border-brand bg-brand text-brand-foreground" : "border-border bg-surface hover:bg-surface-hover")}
                  >
                    <span className="text-lg font-semibold leading-tight tabular-nums">{r.room_number}</span>
                    <span className={cn("text-xs", !active && "text-fg-muted")}>{r.room_type ? floorLabel(r.floor) : "Type à indiquer"}</span>
                  </button>
                );
              })}
            </div>
            <ShowMore left={offered.length - shown} onClick={() => setShown((n) => n + PAGE)} />
          </div>
        )}
      </div>
    </ResponsiveSheet>
  );
}
