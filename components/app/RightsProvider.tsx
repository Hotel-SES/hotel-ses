"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Rights } from "@/lib/permissions";

const RightsContext = createContext<Rights | null>(null);

export function RightsProvider({ rights, children }: { rights: Rights; children: ReactNode }) {
  return <RightsContext.Provider value={rights}>{children}</RightsContext.Provider>;
}

export function useRights(): Rights {
  const rights = useContext(RightsContext);
  if (!rights) throw new Error("useRights() outside RightsProvider (app/(app)/layout.tsx)");
  return rights;
}
