"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { HotelRoom } from "@/utils/roomsData";
import { Fab } from "@/components/app/Fab";
import { ResponsiveSheet } from "@/components/app/ResponsiveSheet";
import { NewTicketForm, PastIncidentForm, type NewTicketInput, type PastIncidentInput } from "@/components/features/Forms";
import { useRights } from "@/components/app/RightsProvider";
import { KIND_ORDER, REQUEST_KINDS, type RequestKind } from "@/lib/request-kinds";
import { useHotelState } from "@/hooks/useHotelState";
import { useTicketMutations } from "@/hooks/useTicketMutations";

type QuickDispatch = { openDispatch: (kind?: RequestKind) => void; openBackfill: () => void };

/** Opens « Créer la demande » from outside the provider (the search's quick action). */
export const OPEN_DISPATCH_EVENT = "ses-open-dispatch";

/** Stable empty list: the quick forms only add requests, they never list them. */
const NO_TICKETS: never[] = [];

/** No-op outside the provider (roles without front-desk dispatch). */
const QuickDispatchContext = createContext<QuickDispatch | null>(null);

/** Open the front desk's « Créer » / « Incident passé » forms, or null when the role has none. */
export const useQuickDispatch = () => useContext(QuickDispatchContext);

/**
 * The front desk's quick forms (room typed by hand), available on every page: a
 * floating « Créer » button plus the two sheets. Mounted by the app layout
 * only for roles with `requests.dispatch`.
 */
export function QuickDispatchProvider({ rooms, children }: { rooms: HotelRoom[]; children: ReactNode }) {
  const router = useRouter();
  const p = useHotelState({ rooms, reclamations: NO_TICKETS });
  const tickets = useTicketMutations(p);
  const [sheet, setSheet] = useState<"dispatch" | "backfill" | null>(null);
  /** The type of the form open, or undefined: it asks. */
  const [kind, setKind] = useState<RequestKind | undefined>();
  const close = useCallback(() => setSheet(null), []);
  useEffect(() => {
    const open = () => setSheet("dispatch");
    window.addEventListener(OPEN_DISPATCH_EVENT, open);
    return () => window.removeEventListener(OPEN_DISPATCH_EVENT, open);
  }, []);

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
  // the front desk's home has the three types as buttons
  const hasTiles = useRights().role === "reception" && pathname === "/dashboard";
  const value = useMemo<QuickDispatch>(() => ({ openDispatch: (k) => { setKind(k); setSheet("dispatch"); }, openBackfill: () => setSheet("backfill") }), []);

  return (
    <QuickDispatchContext.Provider value={value}>
      {children}
      {/* not over the message composer, whose send button sits in the same corner */}
      {!pathname.startsWith("/messages") && !hasTiles && <Fab label="Créer" onClick={() => value.openDispatch(pageKind)} />}
      <ResponsiveSheet
        open={sheet === "dispatch"}
        onOpenChange={(o) => !o && close()}
        title={kind ? REQUEST_KINDS[kind].label : "Créer"}
        description={kind ? REQUEST_KINDS[kind].hint : "Une réclamation d’un client, une intervention pour la maintenance ou une demande pour la gouvernante."}
      >
        <NewTicketForm withRoom kind={kind} onSubmit={dispatch} pending={p.isPending} />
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
