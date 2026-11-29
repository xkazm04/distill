// A photo of a letter, made ready for a model: decoded on this device, scaled so its longest side is at most
// LETTER_IMAGE_MAX_SIDE, and re-encoded as JPEG through a canvas. Re-encoding drops everything but the pixels (EXIF,
// GPS, camera data), and turns HEIC, WebP and the rest into a type the on-device model takes. Nothing is stored.
import { LETTER_IMAGE_MAX_SIDE, LETTER_IMAGE_TYPES, type LetterImageType } from "@distill/engine";

export interface LetterPhoto {
  mimeType: LetterImageType;
  /** Base64 without the `data:` prefix (what an image part takes). */
  data: string;
  width: number;
  height: number;
}

/** A photo Distill cannot use, in words for the person. */
export class PhotoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PhotoError";
  }
}

export const NOT_A_PHOTO = "This file is not a photo. Choose a photo of the letter.";
export const CANNOT_OPEN = "Distill could not open this photo. Take the photo again, or save it as a JPEG and choose that.";

/** Picture files a browser may decode even when it gives no type (a HEIC from a phone often has none). */
const IMAGE_NAME = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif|tiff?)$/i;

/** Whether a chosen file is a picture at all (by type, or by name when the browser gives no type). */
export function isImageFile(file: { type: string; name: string }): boolean {
  return file.type ? file.type.startsWith("image/") : IMAGE_NAME.test(file.name);
}

/** The size a photo is drawn at: the longest side at most `max`, the shape kept, never made larger. */
export function scaledSize(width: number, height: number, max = LETTER_IMAGE_MAX_SIDE): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= max) return { width, height };
  const k = max / longest;
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

interface Decoded { source: CanvasImageSource; width: number; height: number; close?: () => void }

export interface PhotoDeps {
  /** Decodes the file into something a canvas can draw. Default: createImageBitmap (turned as the camera meant). */
  decode?: (file: Blob) => Promise<Decoded>;
  /** A fresh canvas. Default: a DOM canvas. */
  canvas?: () => HTMLCanvasElement;
}

async function decodeDefault(file: Blob): Promise<Decoded> {
  if (typeof createImageBitmap === "function") {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const JPEG_QUALITY = 0.85;

/** File -> scaled JPEG, ready for an image part. Throws PhotoError with words for the person. */
export async function photoToJpeg(file: File, deps: PhotoDeps = {}): Promise<LetterPhoto> {
  if (!isImageFile(file)) throw new PhotoError(NOT_A_PHOTO);
  let decoded: Decoded;
  try {
    decoded = await (deps.decode ?? decodeDefault)(file);
  } catch {
    throw new PhotoError(CANNOT_OPEN);
  }
  try {
    if (!decoded.width || !decoded.height) throw new PhotoError(CANNOT_OPEN);
    const { width, height } = scaledSize(decoded.width, decoded.height);
    const canvas = (deps.canvas ?? (() => document.createElement("canvas")))();
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new PhotoError(CANNOT_OPEN);
    ctx.fillStyle = "white"; // a transparent PNG becomes paper, not black, as JPEG
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(decoded.source, 0, 0, width, height);
    const url = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
    const [, type, data] = /^data:(image\/[a-z]+);base64,(.+)$/.exec(url) ?? [];
    const mimeType = LETTER_IMAGE_TYPES.find((t) => t === type);
    if (!mimeType || !data) throw new PhotoError(CANNOT_OPEN);
    return { mimeType, data, width, height };
  } finally {
    decoded.close?.();
  }
}
