import { db } from "@/lib/server/actions-kit";
import { photoMissing, photoResponse } from "@/lib/server/photo-storage";
import { getSession } from "@/lib/server/session";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9]\d{0,14}$/.test(id)) return photoMissing();
  const session = await getSession();
  if (!session || session.mustChangePassword) return photoMissing();
  const supabase = await db();
  const { data: photo } = await supabase.from("guest_service_photos").select("path, mime_type").eq("id", Number(id)).maybeSingle();
  return photoResponse(photo);
}
