export const SHRINK_MAX_SIDE = 1600;
export const SHRINK_SKIP_BYTES = 300 * 1024;
const WEBP_QUALITY = 0.8;
const JPEG_QUALITY = 0.82;

export const isShrinkable = (type: string) => type.startsWith("image/") && type !== "image/gif" && type !== "image/svg+xml";

export function fitWithin(width: number, height: number, max = SHRINK_MAX_SIDE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

const SENDABLE = /^image\/(jpeg|png|webp)$/;

export function alreadyLight(file: { type: string; size: number }, width: number, height: number, max = SHRINK_MAX_SIDE): boolean {
  return SENDABLE.test(file.type) && file.size <= SHRINK_SKIP_BYTES && Math.max(width, height) <= max;
}

export function keepShrunk(original: { type: string; size: number }, shrunkBytes: number, width: number, height: number, max = SHRINK_MAX_SIDE): boolean {
  if (Math.max(width, height) > max || !SENDABLE.test(original.type)) return true;
  return shrunkBytes < original.size;
}

export function renamed(name: string, type: string): string {
  const ext = type === "image/webp" ? "webp" : "jpg";
  const base = name.replace(/\.[^./\\]+$/, "") || "image";
  return `${base}.${ext}`;
}

function encode(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

export async function shrinkImage(file: File, max = SHRINK_MAX_SIDE): Promise<File> {
  if (!isShrinkable(file.type)) return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return file;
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
