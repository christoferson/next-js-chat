// Image limits shared by the vision page (validation before upload) and /api/chat
// (re-validation). Values per aws/docs/bedrock-runtime/image-input.md.

// Converse ImageBlock formats.
export const IMAGE_FORMATS = ["png", "jpeg", "gif", "webp"] as const;
export type ImageFormat = (typeof IMAGE_FORMATS)[number];

// Nova 2 Lite takes at most 5 images per request, and a session resends every image
// with each turn, so 5 is the cap for the whole session on every model.
export const MAX_IMAGES_PER_SESSION = 5;

// Claude on Bedrock: 5 MB per image, base64-encoded => 3.75 MB of raw bytes.
// 5 images x 5 MB base64 = 25 MB JSON, under the 32mb proxyClientMaxBodySize in
// next.config.mjs (aws/docs/nextjs/proxy-body-size.md).
export const MAX_IMAGE_BYTES = 3_750_000;

// Claude's hard limit per side; larger images are rejected.
export const MAX_IMAGE_DIMENSION = 8000;

// Claude 5.x native resolution: larger images are downscaled by the model anyway, so
// auto-resize targets this long edge to save upload size, tokens and latency.
export const RESIZE_LONG_EDGE = 2576;

export interface ImagePayload {
  format: ImageFormat;
  data: string; // base64, no data: prefix
}

// Real format from the file's magic bytes. The browser's MIME type comes from the file
// extension and can be wrong (e.g. a PNG saved as .jpg); Claude rejects a declared format
// that doesn't match the bytes. Needs the first 12 bytes; null = not a supported format.
export function detectImageFormat(head: Uint8Array): ImageFormat | null {
  const b = head;
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return "gif";
  if (
    b.length >= 12 &&
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && // "RIFF"
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50 // "WEBP"
  ) {
    return "webp";
  }
  return null;
}

export function isImageFormat(value: unknown): value is ImageFormat {
  return typeof value === "string" && (IMAGE_FORMATS as readonly string[]).includes(value);
}

// Decoded size of a base64 string without decoding it.
export function base64Bytes(b64: string): number {
  const padding = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - padding;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
