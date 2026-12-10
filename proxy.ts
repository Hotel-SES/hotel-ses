import { type NextRequest } from "next/server";
import { createClient } from "@/utils/supabase/middleware";
import { isRole } from "@/lib/roles";
import { ACCOUNT_PATHS, PASSWORD_PATH, afterSignIn, routeFor } from "@/lib/routes";

const under = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

/**
 * Every request: refresh the Supabase session, verify it (getClaims checks the JWT
 * signature) and keep signed-out people out of the app's pages. What a signed-in
 * account may open depends on its rights, read from the database: each page checks
 * that itself first (lib/server/session.ts requireRoute) and sends it home otherwise.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const { supabase, response, redirect } = createClient(request);

  const { data } = await supabase.auth.getClaims();
  const app = (data?.claims?.app_metadata ?? {}) as Record<string, unknown>;
  const role = isRole(app.role) ? app.role : null;
  const mustChangePassword = role !== null && app.must_change_password === true;

  // Signed in: the login page sends you to the root, which sends you home (app/page.tsx).
  if (pathname === "/login" || pathname === "/") {
    if (!role) return pathname === "/" ? redirect("/login") : response();
    if (mustChangePassword) return redirect(PASSWORD_PATH);
    return pathname === "/login" ? redirect(afterSignIn(request.nextUrl.searchParams.get("next")) ?? "/") : response();
  }

  // A temporary password is changed before anything else.
  if (mustChangePassword && !under(pathname, PASSWORD_PATH)) return redirect(PASSWORD_PATH);

  // App pages and account pages need a session (the page checks the rights).
  const isAppPage = routeFor(pathname) !== undefined || ACCOUNT_PATHS.some((p) => under(pathname, p));
  // signed in, they come back here (a meeting link opened on a signed-out phone)
  if (isAppPage && !role) return redirect(`/login?next=${encodeURIComponent(pathname + request.nextUrl.search)}`);

  return response();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|serwist/|manifest.webmanifest|offline|icons|splash|.*\\.(?:svg|png|jpg|jpeg|gif|webp|webmanifest)$).*)",
  ],
};
