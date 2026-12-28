"use client";

import { usePathname } from "next/navigation";
import { ContentSkeleton } from "@/components/app/PortalSkeleton";
import { MessagesSkeleton } from "@/components/features/messages/MessagesSkeleton";

export default function Loading() {
  const pathname = usePathname();
  if (pathname === "/messages" || pathname.startsWith("/messages/")) return <MessagesSkeleton thread={pathname !== "/messages"} />;
  return <ContentSkeleton />;
}
