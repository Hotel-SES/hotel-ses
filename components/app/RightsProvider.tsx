"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Rights } from "@/lib/permissions";

const RightsContext = createContext<Rights | null>(null);

/**
 * What the signed-in account may do, for the app's client components: the rights the
 * server read for this request (lib/server/session.ts), set once by app/(app)/layout.tsx.
 * They decide which buttons show; the server actions and the database check again.
 */
export function RightsProvider({ rights, children }: { rights: Rights; children: ReactNode }) {
  return <RightsContext.Provider value={rights}>{children}</RightsContext.Provider>;
}

export function useRights(): Rights {
  const rights = useContext(RightsContext);
  if (!rights) throw new Error("useRights() outside RightsProvider (app/(app)/layout.tsx)");
  return rights;
}
