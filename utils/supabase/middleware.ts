import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

export const createClient = (request: NextRequest) => {
  let supabaseResponse = NextResponse.next({ request });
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
