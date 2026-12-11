import { ImageResponse } from "next/og";
import sharp from "sharp";
import { APP_NAME } from "@/lib/brand";
import { appImageVersion, parseAppImageFile, type AppImage } from "@/lib/app-icons";
import { hotelInitial, hotelLogoUrl, type HotelIdentity } from "@/lib/hotel";
import { loadHotelIdentity } from "@/lib/server/hotel";

/** The app's icons and launch screens, drawn from the hotel's logo (lib/app-icons.ts). */
export const dynamic = "force-dynamic";

const SCREEN = "#111113"; // the app's dark surface, as the manifest's background_color
const INK = "#fafafa";
const MUTED = "#8b8b91"; // --text-muted on the dark surface
const TILE = "#26262b"; // the initial's tile, set off from the launch screen behind it

export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
  const image = parseAppImageFile((await params).file);
  if (!image) return new Response("Not found", { status: 404 });

  const hotel = await loadHotelIdentity();
  const current = new URL(request.url).searchParams.get("v") === appImageVersion(hotel, image);
  const logo = await loadLogo(hotel);
  // a versioned address never changes content; anything else may, once the logo changes
  const cacheControl = current && logo.ok ? "public, max-age=31536000, s-maxage=31536000, immutable" : "public, max-age=300, s-maxage=300";

  if (image.kind === "splash" || !logo.bytes) return drawn(image, hotel, logo.bytes, cacheControl);
  const png = await fromLogo(image, logo.bytes);
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": cacheControl } });
}

/** The logo's bytes; `ok` false when it exists but could not be read (the image then falls back, briefly cached). */
async function loadLogo(hotel: HotelIdentity): Promise<{ bytes: Buffer | null; ok: boolean }> {
  const url = hotelLogoUrl(hotel);
  if (!url) return { bytes: null, ok: true };
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { bytes: Buffer.from(await res.arrayBuffer()), ok: true };
  } catch (error) {
    console.error("Could not read the hotel's logo for the app icon:", error);
    return { bytes: null, ok: false };
  }
}

const roundedMask = (size: number) =>
  Buffer.from(`<svg width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${Math.round(size * 0.2)}" fill="#fff"/></svg>`);

async function fromLogo(image: Exclude<AppImage, { kind: "splash" }>, logo: Buffer): Promise<Buffer> {
  const { size } = image;
  if (image.kind === "icon") {
    return sharp(logo).resize(size, size, { fit: "cover" }).composite([{ input: roundedMask(size), blend: "dest-in" }]).png().toBuffer();
  }
  // maskable and iOS: square and opaque, the logo inside the 80% safe zone on its own corner colour
  const [r, g, b, alpha] = await sharp(logo).ensureAlpha().extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer();
  const background = alpha === 255 ? { r, g, b, alpha: 1 } : { r: 255, g: 255, b: 255, alpha: 1 };
  const inner = Math.round(size * 0.8);
  const scaled = await sharp(logo).resize(inner, inner, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background } })
    .composite([{ input: scaled, gravity: "center" }])
    .flatten({ background })
    .png()
    .toBuffer();
}

/** What needs text: launch screens (logo, the hotel's name, « Propulsé par MAHO ») and any icon without a logo (the hotel's initial). */
async function drawn(image: AppImage, hotel: HotelIdentity, logo: Buffer | null, cacheControl: string) {
  const [width, height] = image.kind === "splash" ? [image.width, image.height] : [image.size, image.size];
  const mark = image.kind === "splash" ? Math.round(Math.min(width, height) * 0.36) : image.kind === "icon" ? width : Math.round(width * 0.8);
  const radius = image.kind === "apple" || image.kind === "maskable" ? 0 : Math.round(mark * 0.2);
  const logoSrc = logo ? `data:image/png;base64,${(await sharp(logo).resize(mark, mark, { fit: "cover" }).png().toBuffer()).toString("base64")}` : null;

  const tile = logoSrc ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={logoSrc} width={mark} height={mark} style={{ borderRadius: radius }} alt="" />
  ) : (
    <div style={{ width: mark, height: mark, borderRadius: radius, background: image.kind === "splash" ? TILE : SCREEN, color: INK, display: "flex", alignItems: "center", justifyContent: "center", fontSize: Math.round(mark * 0.55), fontWeight: 700 }}>
      {hotelInitial(hotel.name)}
    </div>
  );

  const body =
    image.kind === "splash" ? (
      <div style={{ width: "100%", height: "100%", background: SCREEN, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: Math.round(mark * 0.18) }}>
        {tile}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: Math.round(mark * 0.05) }}>
          <div style={{ color: INK, fontSize: Math.round(mark * 0.16), fontWeight: 600 }}>{hotel.name}</div>
          <div style={{ color: MUTED, fontSize: Math.round(mark * 0.075) }}>{`Propulsé par ${APP_NAME.toUpperCase()}`}</div>
        </div>
      </div>
    ) : (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: radius ? "transparent" : SCREEN }}>{tile}</div>
    );

  return new ImageResponse(body, { width, height, headers: { "Cache-Control": cacheControl } });
}
