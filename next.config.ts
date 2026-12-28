import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import type { NextConfig } from "next";
import { withSerwist } from "@serwist/turbopack";

/** The release (package.json) and the commit it was built from, shown in the app (lib/version.ts). */
const version: string = JSON.parse(readFileSync("package.json", "utf8")).version;
function buildCommit(): string {
  // Vercel sets VERCEL_GIT_COMMIT_SHA; the Docker build passes GIT_COMMIT (no .git inside);
  // a local build asks git; none of them: no commit shown
  const sha = process.env.VERCEL_GIT_COMMIT_SHA || process.env.GIT_COMMIT;
  if (sha) return sha.slice(0, 7);
  try {
    return execSync("git rev-parse --short=7 HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "";
  }
}

const nextConfig: NextConfig = {
  // A self-contained server in .next/standalone (server.js + only the traced node_modules),
  // run by the Docker image on the VPS (see Dockerfile).
  output: "standalone",
  // fixed at build time, in the server and the browser bundles alike
  env: { APP_VERSION: version, APP_COMMIT: buildCommit() },
  // Dev server only: also serve dev assets (scripts, HMR) to http://127.0.0.1:3000,
  // not just localhost. Without it the page renders but never hydrates there.
  allowedDevOrigins: ["127.0.0.1"],
  // « Parc des chambres » and « Listes » became tabs of « Configuration » (2026-12-04)
  // browsers that ask for /favicon.ico get the icon drawn from the hotel's logo
  async rewrites() {
    return [{ source: "/favicon.ico", destination: "/brand/icon-48.png" }];
  },
  async redirects() {
    return [
      { source: "/admin/rooms", destination: "/admin/config?tab=rooms", permanent: false },
      { source: "/admin/lists", destination: "/admin/config?tab=problems", permanent: false },
      { source: "/staff/services", destination: "/admin/config?tab=services", permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            // the app's own pages may ask for the microphone (voice messages) and the camera (meetings); no embedded page may
            value: "camera=(self), microphone=(self), geolocation=()",
          },
          {
            // Turns off the legacy XSS auditor of old browsers, which could itself be abused (OWASP: send 0).
            key: "X-XSS-Protection",
            value: "0",
          },
        ],
      },
      {
        // the service worker script must always be revalidated, so updates are found
        source: "/serwist/:path*",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
      {
        source: "/manifest.webmanifest",
        headers: [
          { key: "Cache-Control", value: "public, max-age=0, must-revalidate" }, // follows a new logo at once
          { key: "Content-Type", value: "application/manifest+json" },
        ],
      },
    ];
  },
};

export default withSerwist(nextConfig);
