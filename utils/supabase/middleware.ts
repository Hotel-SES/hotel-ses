import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

/**
 * Supabase client for the proxy (one per request). Refreshed session cookies are
 * written to both the request (so server components of this request see them) and
 * the response, with the no-cache headers Supabase sends alongside them, so no CDN
 * or proxy ever serves one person's session to another.
 * `response()` returns the response to send; `redirect()` carries the same cookies
 * and headers.
 */
export const createClient = (request: NextRequest) => {
  let supabaseResponse = NextResponse.next({ request });
  // given with the first cookie write only, so kept for every response built after it
  let cacheHeaders: Record<string, string> = {};

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        cacheHeaders = { ...cacheHeaders, ...headers };
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => supabaseResponse.cookies.set(name, value, options));
        Object.entries(cacheHeaders).forEach(([key, value]) => supabaseResponse.headers.set(key, value));
      },
    },
  });

  return {
    supabase,
    response: () => supabaseResponse,
    redirect: (to: string) => {
      const res = NextResponse.redirect(new URL(to, request.url));
      supabaseResponse.cookies.getAll().forEach((cookie) => res.cookies.set(cookie));
      Object.entries(cacheHeaders).forEach(([key, value]) => res.headers.set(key, value));
      return res;
    },
  };
};
