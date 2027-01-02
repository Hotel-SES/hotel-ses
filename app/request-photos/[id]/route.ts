import { db } from "@/lib/server/actions-kit";
import { getSession } from "@/lib/server/session";
import { PHOTOS_BUCKET } from "@/lib/photos";
import { createAdminClient } from "@/utils/supabase/admin";

const missing = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9]\d{0,14}$/.test(id)) return missing();
  const session = await getSession();
  if (!session || session.mustChangePassword) return missing();
  const supabase = await db();
  const { data: photo } = await supabase.from("reclamation_photos").select("path, mime_type").eq("id", Number(id)).maybeSingle();
  if (!photo) return missing();
  const { data: file, error } = await createAdminClient().storage.from(PHOTOS_BUCKET).download(photo.path);
  if (error || !file) return missing();
  return new Response(file, {
    headers: {
      "Content-Type": photo.mime_type,
      "Cache-Control": "private, max-age=3600",
      "Content-Security-Policy": "default-src 'none'",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
