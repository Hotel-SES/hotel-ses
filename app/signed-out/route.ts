import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { getSession } from "@/lib/server/session";

export async function GET(request: NextRequest) {
  if (await getSession()) return NextResponse.redirect(new URL("/", request.url));
  await createClient(await cookies()).auth.signOut({ scope: "local" });
  return NextResponse.redirect(new URL("/login?ended=1", request.url));
}
