import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import type { NextConfig } from "next";
import { withSerwist } from "@serwist/turbopack";

const version: string = JSON.parse(readFileSync("package.json", "utf8")).version;
function buildCommit(): string {
  const sha = process.env.VERCEL_GIT_COMMIT_SHA || process.env.GIT_COMMIT;
  if (sha) return sha.slice(0, 7);
  try {
    return execSync("git rev-parse --short=7 HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "";
  }
}

const nextConfig: NextConfig = {
  output: "standalone",
  env: { APP_VERSION: version, APP_COMMIT: buildCommit() },
  allowedDevOrigins: ["127.0.0.1"],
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
            value: "camera=(self), microphone=(self), geolocation=()",
          },
          {
            key: "X-XSS-Protection",
            value: "0",
          },
        ],
      },
      {
        source: "/serwist/:path*",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
      {
        source: "/manifest.webmanifest",
        headers: [
          { key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
          { key: "Content-Type", value: "application/manifest+json" },
        ],
      },
    ];
  },
};

export default withSerwist(nextConfig);
