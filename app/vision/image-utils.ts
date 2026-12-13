// Browser-side image preparation for the image page: format check, size validation and
// optional downscaling, per the limits in lib/images.ts (aws/docs/bedrock-runtime/
// image-input.md). Images stay in memory only (object URLs + base64 in state).

import {
  detectImageFormat,
  formatBytes,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_DIMENSION,
  RESIZE_LONG_EDGE,
  type ImagePayload,
} from "@/lib/images";

export interface SessionImage extends ImagePayload {
  id: string;
  name: string;
  url: string; // object URL of exactly what is sent
  width: number;
  height: number;
  bytes: number;
  original?: { width: number; height: number; bytes: number }; // set when resized
}

// JPEG qualities tried in order until the result fits MAX_IMAGE_BYTES.
const JPEG_QUALITIES = [0.85, 0.7, 0.55];

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

async function downscale(bitmap: ImageBitmap): Promise<{ blob: Blob; width: number; height: number }> {
  const scale = Math.min(1, RESIZE_LONG_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available in this browser");
  // JPEG has no alpha: paint transparent areas white instead of black.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);

  let blob: Blob | null = null;
  for (const quality of JPEG_QUALITIES) {
    blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality));
    if (blob && blob.size <= MAX_IMAGE_BYTES) break;
  }
  if (!blob || blob.size > MAX_IMAGE_BYTES) throw new Error("could not be compressed enough");
  return { blob, width, height };
}

// Resolves to an image ready to send, or throws an Error whose message is user-facing.
export async function prepareImage(file: File, autoResize: boolean): Promise<SessionImage> {
  const name = file.name || "Pasted image";
  // Format from the bytes, not file.type (which follows the extension and can lie).
  const original = new Uint8Array(await file.arrayBuffer());
  const format = detectImageFormat(original.subarray(0, 12));
  if (!format) {
    throw new Error(
      `${name}: unsupported format${file.type ? ` (${file.type})` : ""}. Use PNG, JPEG, GIF or WebP.`
    );
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(`${name}: could not be read as an image.`);
  }

  try {
    const { width, height } = bitmap;
    const longEdge = Math.max(width, height);
    const needsResize = longEdge > RESIZE_LONG_EDGE || file.size > MAX_IMAGE_BYTES;

    if (!autoResize || !needsResize) {
      if (longEdge > MAX_IMAGE_DIMENSION) {
        throw new Error(
          `${name}: ${width}×${height} px exceeds the ${MAX_IMAGE_DIMENSION} px limit. Turn on auto-resize or use a smaller image.`
        );
      }
      if (file.size > MAX_IMAGE_BYTES) {
        throw new Error(
          `${name}: ${formatBytes(file.size)} exceeds the ${formatBytes(MAX_IMAGE_BYTES)} limit. Turn on auto-resize or use a smaller image.`
        );
      }
      return {
        id: crypto.randomUUID(),
        name,
        format,
        data: toBase64(original),
        url: URL.createObjectURL(file),
        width,
        height,
        bytes: file.size,
      };
    }

    let resized;
    try {
      resized = await downscale(bitmap);
    } catch (err) {
      throw new Error(`${name}: ${err instanceof Error ? err.message : "resize failed"}.`);
    }
    const bytes = new Uint8Array(await resized.blob.arrayBuffer());
    return {
      id: crypto.randomUUID(),
      name,
      format: "jpeg",
      data: toBase64(bytes),
      url: URL.createObjectURL(resized.blob),
      width: resized.width,
      height: resized.height,
      bytes: resized.blob.size,
      original: { width, height, bytes: file.size },
    };
  } finally {
    bitmap.close();
  }
}
