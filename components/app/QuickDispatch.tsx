"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { HotelRoom } from "@/utils/roomsData";
import { Fab } from "@/components/app/Fab";
import { ResponsiveSheet } from "@/components/app/ResponsiveSheet";
import { NewTicketForm, PastIncidentForm, type NewTicketInput, type PastIncidentInput } from "@/components/features/Forms";
import { useRights } from "@/components/app/RightsProvider";
import { KIND_ORDER, REQUEST_KINDS, type RequestKind } from "@/lib/request-kinds";
import { useHotelState } from "@/hooks/useHotelState";
import { useTicketMutations } from "@/hooks/useTicketMutations";

type QuickDispatch = { openDispatch: (kind?: RequestKind, room?: string) => void; openBackfill: () => void };

const NO_TICKETS: never[] = [];

const QuickDispatchContext = createContext<QuickDispatch | null>(null);

export const useQuickDispatch = () => useContext(QuickDispatchContext);

export function QuickDispatchProvider({ rooms, children }: { rooms: HotelRoom[]; children: ReactNode }) {
  const router = useRouter();
  const p = useHotelState({ rooms, reclamations: NO_TICKETS });
  const tickets = useTicketMutations(p);
  const [sheet, setSheet] = useState<"dispatch" | "backfill" | null>(null);
  const [kind, setKind] = useState<RequestKind | undefined>();
  const [room, setRoom] = useState<string | undefined>();
  const close = useCallback(() => setSheet(null), []);

  const findRoom = (number?: string) => {
    const room = number ? rooms.find((r) => r.room_number === number) : undefined;
    if (!room) p.flash("danger", number ? `Aucune chambre n° ${number}.` : "Saisissez un numéro de chambre.");
    return room;
  };
  const dispatch = async (input: NewTicketInput) => {
    const room = findRoom(input.room);
    const ok = room ? await tickets.createTicket(room, input) : false;
    if (ok) {
      close();
      router.refresh();
    }
    return ok;
  };
  const backfill = async (input: PastIncidentInput) => {
    const room = findRoom(input.room);
    const ok = room ? await tickets.recordPast(room, input) : false;
    if (ok) {
      close();
      router.refresh();
    }
    return ok;
  };

  const pathname = usePathname();
  const pageKind = KIND_ORDER.find((k) => REQUEST_KINDS[k].path === pathname);
  const hasTiles = useRights().role === "reception" && pathname === "/dashboard";
  const value = useMemo<QuickDispatch>(() => ({ openDispatch: (k, number) => { setKind(k); setRoom(number); setSheet("dispatch"); }, openBackfill: () => setSheet("backfill") }), []);

  return (
    <QuickDispatchContext.Provider value={value}>
      {children}
      {!pathname.startsWith("/messages") && !hasTiles && <Fab label="Créer" onClick={() => value.openDispatch(pageKind)} />}
      <ResponsiveSheet
        open={sheet === "dispatch"}
        onOpenChange={(o) => !o && close()}
        title={kind ? REQUEST_KINDS[kind].label : "Créer"}
        description={kind ? REQUEST_KINDS[kind].hint : "Une réclamation d’un client, une intervention pour la maintenance ou une demande pour la gouvernante."}
      >
        <NewTicketForm withRoom room={room} kind={kind} onSubmit={dispatch} pending={p.isPending} />
      </ResponsiveSheet>
      <ResponsiveSheet
        open={sheet === "backfill"}
        onOpenChange={(o) => !o && close()}
        title="Saisir un incident passé"
        description="Ajoutez un problème antérieur à l’historique d’une chambre, avec sa date réelle."
      >
        <PastIncidentForm withRoom onSubmit={backfill} pending={p.isPending} />
      </ResponsiveSheet>
    </QuickDispatchContext.Provider>
  );
}
