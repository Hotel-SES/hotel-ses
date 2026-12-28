import { pushTo } from "@/lib/server/notify";
import { createAdminClient } from "@/utils/supabase/admin";

type OutboxRow = { id: number; staff_id: number; title: string; body: string | null; link: string | null; tag: string | null; ring: boolean };

export async function POST() {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("push_outbox_claim");
  if (error) {
    console.error("Failed to claim the push queue:", error);
    return new Response("Not claimed", { status: 500 });
  }
  const rows = (data ?? []) as OutboxRow[];
  if (rows.length === 0) return new Response(null, { status: 204 });

  const alerts = Map.groupBy(rows, (r) => JSON.stringify([r.title, r.body, r.link, r.tag, r.ring]));
  await Promise.allSettled(
    [...alerts.values()].map((group) => {
      const [first] = group;
      return pushTo(
        group.map((r) => r.staff_id),
        { title: first.title, body: first.body ?? undefined, link: first.link ?? undefined, tag: first.tag ?? undefined, ring: first.ring }
      );
    })
  );
  const { error: sentError } = await admin.rpc("push_outbox_sent", { p_ids: rows.map((r) => r.id) });
  if (sentError) console.error("Failed to mark the push queue sent:", sentError);
  return new Response(null, { status: 204 });
}
