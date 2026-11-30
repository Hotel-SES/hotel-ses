import { Avatar, Style } from "@dicebear/core";
import definition from "@dicebear/styles/initials.json";
import { AVATAR_SEED_PATTERN } from "@/lib/avatar";

/**
 * GET /avatars/<seed>.svg: the avatar of a seed (lib/avatar.ts), drawn here with
 * DiceBear's library and its « Initials » style (CC0): the person's initials on a
 * colour, both taken from their username (prenom.nom gives the two letters). The same
 * seed always gives the same picture, so browsers and the CDN keep it. The proxy skips
 * .svg paths: the picture says nothing about the person beyond the seed in its address.
 */

const style = new Style(definition);

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const seed = file.endsWith(".svg") ? file.slice(0, -4) : "";
  if (!AVATAR_SEED_PATTERN.test(seed)) return new Response("Not found", { status: 404 });

  // "u" + username: the username is what is drawn; an employee number is drawn as it is
  const svg = new Avatar(style, { seed: seed.startsWith("u") ? seed.slice(1) : seed }).toString();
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
