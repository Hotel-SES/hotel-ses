import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { getSession } from "@/lib/server/session";

/**
 * A session whose account was disabled (or removed) still has its cookies: they are
 * cleared here, then /login says why. An account that may still use the app is only
 * sent home, so a link to this page cannot sign anyone out.
 */
export async function GET(request: NextRequest) {
  if (await getSession()) return NextResponse.redirect(new URL("/", request.url));
  await createClient(await cookies()).auth.signOut({ scope: "local" });
  return NextResponse.redirect(new URL("/login?ended=1", request.url));
}
