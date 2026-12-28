import { Avatar, Style } from "@dicebear/core";
import definition from "@dicebear/styles/initials.json";
import { AVATAR_SEED_PATTERN } from "@/lib/avatar";

const style = new Style(definition);

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const seed = file.endsWith(".svg") ? file.slice(0, -4) : "";
  if (!AVATAR_SEED_PATTERN.test(seed)) return new Response("Not found", { status: 404 });

  const svg = new Avatar(style, { seed: seed.slice(1) }).toString();
  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=86400, s-maxage=31536000",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
    },
  });
}
