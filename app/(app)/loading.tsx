"use client";

import { usePathname } from "next/navigation";
import { ContentSkeleton } from "@/components/app/PortalSkeleton";
import { MessagesSkeleton } from "@/components/features/messages/MessagesSkeleton";

/**
 * Shown inside the shell while a page loads its data, in the shape of the page on its
 * way. Messages take the whole screen (AppShell): a page skeleton there would stack
 * under the messenger's own (taller than the screen) before it arrives.
 */
export default function Loading() {
  const pathname = usePathname();
  if (pathname === "/messages" || pathname.startsWith("/messages/")) return <MessagesSkeleton thread={pathname !== "/messages"} />;
  return <ContentSkeleton />;
}
