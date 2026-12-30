"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { subscribeSignedIn } from "@/utils/supabase/realtime";

export function useTableRefresh(table: string, enabled: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!enabled) return;
    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let wasDown = false;
    const build = () =>
      supabase.channel(`refresh-${table}`).on("postgres_changes", { event: "*", schema: "public", table }, () => {
        clearTimeout(timer);
        timer = setTimeout(() => router.refresh(), 200);
      });
    const leave = subscribeSignedIn(supabase, build, (status) => {
      if (status !== "SUBSCRIBED") wasDown = true;
      else if (wasDown) {
        wasDown = false;
        router.refresh();
      }
    });
    return () => {
      clearTimeout(timer);
      leave();
    };
  }, [table, enabled, router]);
}
