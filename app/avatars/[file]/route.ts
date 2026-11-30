import { Avatar, Style } from "@dicebear/core";
import definition from "@dicebear/styles/notionists-neutral.json";
import { AVATAR_SEED_PATTERN } from "@/lib/avatar";

/**
 * GET /avatars/<seed>.svg: the avatar of a seed (lib/avatar.ts), drawn here with
 * DiceBear's library and the « Notionists Neutral » style (CC0). The same seed always
 * gives the same drawing, so browsers and the CDN keep it. The proxy skips .svg
 * paths: the drawing says nothing about the person beyond the seed in its address.
 */

const style = new Style(definition);

/** Soft backgrounds that read on light and dark surfaces; the seed picks one. */
const BACKGROUNDS = ["b6e3f4", "c0aede", "d1d4f9", "ffd5dc", "ffdfbf", "c1e7d0"];

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const seed = file.endsWith(".svg") ? file.slice(0, -4) : "";
  if (!AVATAR_SEED_PATTERN.test(seed)) return new Response("Not found", { status: 404 });

  const svg = new Avatar(style, { seed, backgroundColor: BACKGROUNDS }).toString();
  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      // a day in the browser, a year on the CDN (emptied by each deployment)
      "Cache-Control": "public, max-age=86400, s-maxage=31536000",
      // opened directly, the file may draw and nothing else
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
    },
  });
}
