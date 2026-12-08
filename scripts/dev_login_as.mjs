/**
 * Local test helper, never deployed: signs any account in to the app running on this
 * machine without its password, to test what each role sees.
 *
 *   node scripts/dev_login_as.mjs [--app 3000] [--port 3099]
 *   then open http://localhost:3099/as/<username>?to=/calendar
 *
 * The server key makes a one-time sign-in link, the helper redeems it and sets the
 * app's session cookie (cookies on localhost are shared by every port), then sends the
 * browser to the app. In `to`, write a `?` as %3F.
 *
 * It listens on 127.0.0.1 only and redirects only to localhost. It reads .env and
 * .env.local (SUPABASE_SECRET_KEY) from the folder it is run in: run it from the
 * project root. It signs in to whatever database those point at, production included.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, arg, i, all) => {
    if (arg.startsWith("--")) pairs.push([arg.slice(2), all[i + 1]]);
    return pairs;
  }, []),
);
const appPort = Number(args.app ?? 3000);
const port = Number(args.port ?? 3099);

const root = process.cwd();
const require = createRequire(path.join(root, "package.json"));
const { createClient } = require("@supabase/supabase-js");
const { createServerClient, serializeCookieHeader } = require("@supabase/ssr");

const env = {};
for (const file of [".env", ".env.local"]) {
  const p = path.join(root, file);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const publishable = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !publishable || !env.SUPABASE_SECRET_KEY) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or SUPABASE_SECRET_KEY in .env.local");
  process.exit(1);
}
const admin = createClient(url, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

http
  .createServer(async (req, res) => {
    try {
      const u = new URL(req.url, `http://localhost:${port}`);
      const m = u.pathname.match(/^\/as\/([a-z0-9._-]+)$/i);
      if (!m) return res.writeHead(404).end("use /as/<username>?to=/path");
      const email = `${m[1].toLowerCase()}@staff.hotel-ses.local`;
      const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
      if (link.error) throw link.error;
      const cookies = [];
      const client = createServerClient(url, publishable, {
        cookies: { getAll: () => [], setAll: (list) => cookies.push(...list) },
      });
      const { error } = await client.auth.verifyOtp({ type: "magiclink", token_hash: link.data.properties.hashed_token });
      if (error) throw error;
      const to = u.searchParams.get("to") || "/";
      // A session is one cookie, or several chunks (.0, .1, …) when it is long. The previous
      // account's other form would stay beside the new one and may win: expire it.
      const base = cookies[0].name.replace(/\.\d+$/, "");
      const stale = [base, ...Array.from({ length: 5 }, (_, i) => `${base}.${i}`)].filter((name) => !cookies.some((c) => c.name === name));
      res.writeHead(302, {
        "Set-Cookie": [
          ...cookies.map(({ name, value, options }) => serializeCookieHeader(name, value, { ...options, path: "/", domain: undefined, secure: false })),
          ...stale.map((name) => serializeCookieHeader(name, "", { path: "/", maxAge: 0 })),
        ],
        Location: `http://localhost:${appPort}${to.startsWith("/") && !to.startsWith("//") ? to : "/"}`,
      });
      res.end();
    } catch (e) {
      res.writeHead(500).end(String(e?.message ?? e));
    }
  })
  .listen(port, "127.0.0.1", () => console.log(`login helper on http://localhost:${port}, app on :${appPort}`));
