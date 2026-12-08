/**
 * Pictures are made lighter in the browser before they are sent (request photos,
 * message attachments): the phone sends a few hundred KB instead of several MB, and
 * the stored file is what everyone downloads after.
 *
 *  - the longest side at most 1600 px, the proportions and the camera's orientation
 *    kept;
 *  - WebP when the browser can write it (smaller than JPEG at the same look, and it
 *    keeps text in screenshots sharper and transparency), JPEG otherwise, on white;
 *  - re-drawing drops the file's metadata, including a photo's GPS position;
 *  - left as they are: GIFs (their animation would be lost), pictures already small
 *    and within the size, a format this browser cannot read (HEIC on a computer), and
 *    any picture the shrinking would not make lighter.
 *
 * The decisions are plain functions (tested); `shrinkImage` does the drawing.
 */

export const SHRINK_MAX_SIDE = 1600;
/** A picture this light and within the size is sent as it is. */
export const SHRINK_SKIP_BYTES = 300 * 1024;
const WEBP_QUALITY = 0.8;
const JPEG_QUALITY = 0.82;

/** What the browser can redraw into a lighter picture. */
export const isShrinkable = (type: string) => type.startsWith("image/") && type !== "image/gif" && type !== "image/svg+xml";

/** The size a picture is shrunk to: its longest side at most `max`, the proportions kept. */
export function fitWithin(width: number, height: number, max = SHRINK_MAX_SIDE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

const SENDABLE = /^image\/(jpeg|png|webp)$/;

/** Already light enough: small, within the size, and in a format every browser shows. */
export function alreadyLight(file: { type: string; size: number }, width: number, height: number, max = SHRINK_MAX_SIDE): boolean {
  return SENDABLE.test(file.type) && file.size <= SHRINK_SKIP_BYTES && Math.max(width, height) <= max;
}

/** The shrunk picture is kept unless the original was within the size, shown everywhere, and no heavier. */
export function keepShrunk(original: { type: string; size: number }, shrunkBytes: number, width: number, height: number, max = SHRINK_MAX_SIDE): boolean {
  if (Math.max(width, height) > max || !SENDABLE.test(original.type)) return true;
  return shrunkBytes < original.size;
}

/** The file's name with the extension of its new format: `IMG_1234.HEIC` → `IMG_1234.webp`. */
export function renamed(name: string, type: string): string {
  const ext = type === "image/webp" ? "webp" : "jpg";
  const base = name.replace(/\.[^./\\]+$/, "") || "image";
  return `${base}.${ext}`;
}

function encode(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * The picture made lighter, as a file to send; the same file when it is better left
 * as it is (see above). Never throws: a picture it cannot redraw goes as it is.
 */
export async function shrinkImage(file: File, max = SHRINK_MAX_SIDE): Promise<File> {
  if (!isShrinkable(file.type)) return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return file; // a format this browser cannot read
  }
  try {
    if (alreadyLight(file, bitmap.width, bitmap.height, max)) return file;
    const { width, height } = fitWithin(bitmap.width, bitmap.height, max);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.drawImage(bitmap, 0, 0, width, height);

    // a browser that cannot write WebP returns a PNG instead: then JPEG, on white
    let blob = await encode(canvas, "image/webp", WEBP_QUALITY);
    if (blob?.type !== "image/webp") {
      context.globalCompositeOperation = "destination-over";
      context.fillStyle = "#fff";
      context.fillRect(0, 0, width, height);
      blob = await encode(canvas, "image/jpeg", JPEG_QUALITY);
    }
    if (!blob || !keepShrunk(file, blob.size, bitmap.width, bitmap.height, max)) return file;
    return new File([blob], renamed(file.name, blob.type), { type: blob.type, lastModified: file.lastModified });
  } catch {
    return file;
  } finally {
    bitmap.close();
  }
}
