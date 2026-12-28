import { type NextRequest } from "next/server";
import { createClient } from "@/utils/supabase/middleware";
import { ACCOUNT_PATHS, PASSWORD_PATH, afterSignIn, routeFor } from "@/lib/routes";

const under = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const { supabase, response, redirect } = createClient(request);

  const { data } = await supabase.auth.getClaims();
  const signedIn = typeof data?.claims?.sub === "string";
  const app = (data?.claims?.app_metadata ?? {}) as Record<string, unknown>;
  const mustChangePassword = signedIn && app.must_change_password === true;

  if (pathname === "/login" || pathname === "/") {
    if (!signedIn) return pathname === "/" ? redirect("/login") : response();
    if (mustChangePassword) return redirect(PASSWORD_PATH);
    return pathname === "/login" ? redirect(afterSignIn(request.nextUrl.searchParams.get("next")) ?? "/") : response();
  }

  if (mustChangePassword && !under(pathname, PASSWORD_PATH)) return redirect(PASSWORD_PATH);

  const isAppPage = routeFor(pathname) !== undefined || ACCOUNT_PATHS.some((p) => under(pathname, p));
  if (isAppPage && !signedIn) return redirect(`/login?next=${encodeURIComponent(pathname + request.nextUrl.search)}`);

  return response();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|serwist/|manifest.webmanifest|offline|brand|.*\\.(?:svg|png|jpg|jpeg|gif|webp|webmanifest)$).*)",
  ],
};
