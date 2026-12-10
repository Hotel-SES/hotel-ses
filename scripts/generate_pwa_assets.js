/**
 * App icons and iOS launch screens, made from the hotel's logo (assets/app-icon.jpg)
 * and the product's name (lib/brand.json). Run after changing either:
 *   node scripts/generate_pwa_assets.js
 */
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");
const brand = require("../lib/brand.json");

const SOURCE = path.join(__dirname, "../assets/app-icon.jpg");
const iconsDir = path.join(__dirname, "../public/icons");
const splashDir = path.join(__dirname, "../public/splash");
fs.mkdirSync(iconsDir, { recursive: true });
fs.mkdirSync(splashDir, { recursive: true });

const escapeXml = (s) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function run() {
  // the logo's own blue, read from its corner, fills the margins of padded icons
  const { data } = await sharp(SOURCE).extract({ left: 2, top: 2, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
  const background = { r: data[0], g: data[1], b: data[2], alpha: 1 };

  // browser tabs and desktops show the icon as is: rounded corners, transparent outside
  const rounded = async (size) => {
    const r = Math.round(size * 0.2);
    const mask = Buffer.from(`<svg width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${r}" fill="#fff"/></svg>`);
    return sharp(SOURCE).resize(size, size, { fit: "cover" }).composite([{ input: mask, blend: "dest-in" }]).png();
  };
  // maskable and iOS: the system cuts its own shape (iOS fills transparency with black), so square
  // with the logo inside the 80% safe zone
  const maskable = async (size) => {
    const inner = Math.round(size * 0.8);
    const logo = await sharp(SOURCE).resize(inner, inner).png().toBuffer();
    return sharp({ create: { width: size, height: size, channels: 4, background } })
      .composite([{ input: logo, gravity: "center" }])
      .png();
  };

  for (const size of [72, 96, 128, 144, 152, 192, 384, 512]) await (await rounded(size)).toFile(path.join(iconsDir, `icon-${size}x${size}.png`));
  for (const size of [192, 512]) await (await maskable(size)).toFile(path.join(iconsDir, `icon-maskable-${size}x${size}.png`));
  await (await maskable(180)).toFile(path.join(iconsDir, "apple-touch-icon.png"));
  await (await rounded(32)).toFile(path.join(iconsDir, "favicon-32x32.png"));
  await (await rounded(16)).toFile(path.join(iconsDir, "favicon-16x16.png"));
  await (await rounded(48)).toFile(path.join(__dirname, "../public/favicon.ico"));
  console.log("✓ icons");

  const splashSizes = [
    [640, 1136], [750, 1334], [1125, 2436], [1170, 2532],
    [1179, 2556], [1290, 2796], [1536, 2048], [2048, 2732],
  ];
  for (const [width, height] of splashSizes) {
    const logoSize = Math.round(Math.min(width, height) * 0.36);
    const radius = Math.round(logoSize * 0.22);
    const mask = Buffer.from(`<svg width="${logoSize}" height="${logoSize}"><rect width="${logoSize}" height="${logoSize}" rx="${radius}" fill="#fff"/></svg>`);
    const logo = await sharp(SOURCE).resize(logoSize, logoSize).composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
    const fontSize = Math.round(logoSize * 0.2);
    const top = Math.round(height / 2 - logoSize / 2 - fontSize);
    const name = Buffer.from(
      `<svg width="${width}" height="${height}"><text x="${width / 2}" y="${top + logoSize + fontSize * 1.9}" font-family="Segoe UI, Helvetica, Arial, sans-serif" font-size="${fontSize}" font-weight="600" fill="#fafafa" text-anchor="middle">${escapeXml(brand.name)}</text></svg>`,
    );
    await sharp({ create: { width, height, channels: 4, background: "#111113" } })
      .composite([{ input: logo, left: Math.round((width - logoSize) / 2), top }, { input: name, left: 0, top: 0 }])
      .png()
      .toFile(path.join(splashDir, `splash-${width}x${height}.png`));
  }
  console.log("✓ launch screens");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
