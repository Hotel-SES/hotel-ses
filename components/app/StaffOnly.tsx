"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { GUEST_PATH } from "@/lib/checkin";

export function StaffOnly({ children }: { children: ReactNode }) {
  return usePathname().startsWith(GUEST_PATH) ? null : children;
}
