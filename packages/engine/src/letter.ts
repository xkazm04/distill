// Spark hackathon-eligibility WP1 (contract; the Letter builder fills it). The ONE door for a model's reading of a
// letter: `readLetter` output is untrusted input. Closed keys, plain text only (no HTML), caps per field; an answer
// with no usable summary is refused, never repaired into one.
import type { Letter } from "./types.js";

/** The image types the on-device model takes (the AI Logic SDK's ChromeAdapter accepts only these on device). */
export const LETTER_IMAGE_TYPES = ["image/jpeg", "image/png"] as const;
export type LetterImageType = (typeof LETTER_IMAGE_TYPES)[number];

/** Longest side, in pixels, a photo is scaled to before it goes to a model. */
export const LETTER_IMAGE_MAX_SIDE = 1600;

export interface LetterRead {
  /** Null when nothing usable came back: the surface says so plainly. */
  letter: Letter | null;
  /** Keys, actions or values the door dropped (unknown keys, HTML, over-long text), counted for the screen. */
  dropped: number;
}

/** Checks a `readLetter` answer. */
export function parseLetter(raw: unknown): LetterRead {
  void raw;
  return { letter: null, dropped: 0 };
}
