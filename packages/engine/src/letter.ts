// Spark hackathon-eligibility WP1. The ONE door for a model's reading of a letter: `readLetter` output is untrusted
// input. Closed keys, plain text only (no HTML), caps per field; an answer with no usable summary is refused, never
// repaired into one.
import type { Letter, LetterAction } from "./types.js";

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

/** Longest text kept per field. A longer value is dropped (and counted), never cut into a different sentence. */
const SUMMARY_CAP = 600;
const FIELD_CAP = 200;
const WHAT_CAP = 300;
const BY_CAP = 80;
const ACTIONS_MAX = 8;

const TEXT_KEYS = ["sender", "subject", "deadline", "amountDue"] as const;
const LETTER_KEYS = new Set<string>([...TEXT_KEYS, "lang", "summary", "actions"]);
const ACTION_KEYS = new Set<string>(["what", "by"]);

/** Markup in a value: a tag start (`<` then a letter, `/` or `!`) or an HTML entity (`&lt;`, `&#60;`, `&#x3c;`). */
const HTML_LIKE = /<[a-z/!]|&(?:[a-z][a-z0-9]*|#\d+|#x[0-9a-f]+);/i;
const LANG_CODE = /^[a-z]{2,3}$/i;

type Text = { ok: true; text: string } | { ok: false; absent: boolean };

/** A plain-text value: a trimmed string, no markup, within the cap. Absent (undefined, null, empty) is not a drop. */
function text(v: unknown, cap: number): Text {
  if (v === undefined || v === null) return { ok: false, absent: true };
  if (typeof v !== "string") return { ok: false, absent: false };
  const t = v.trim();
  if (!t) return { ok: false, absent: true };
  if (HTML_LIKE.test(t) || t.length > cap) return { ok: false, absent: false };
  return { ok: true, text: t };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Checks a `readLetter` answer. */
export function parseLetter(raw: unknown): LetterRead {
  if (!isRecord(raw)) return { letter: null, dropped: 0 };
  let dropped = 0;

  for (const k of Object.keys(raw)) if (!LETTER_KEYS.has(k)) dropped++;

  const out: Partial<Letter> = {};
  for (const k of TEXT_KEYS) {
    const t = text(raw[k], FIELD_CAP);
    if (t.ok) out[k] = t.text;
    else if (!t.absent) dropped++;
  }

  const lang = text(raw.lang, FIELD_CAP);
  if (lang.ok && LANG_CODE.test(lang.text)) out.lang = lang.text.toLowerCase();
  else if (lang.ok || !lang.absent) dropped++;

  const summary = text(raw.summary, SUMMARY_CAP);
  if (!summary.ok && !summary.absent) dropped++;

  const actions: LetterAction[] = [];
  if (Array.isArray(raw.actions)) {
    for (const a of raw.actions) {
      if (!isRecord(a)) { dropped++; continue; }
      const what = text(a.what, WHAT_CAP);
      if (!what.ok) { dropped++; continue; }
      if (actions.length >= ACTIONS_MAX) { dropped++; continue; }
      for (const k of Object.keys(a)) if (!ACTION_KEYS.has(k)) dropped++;
      const action: LetterAction = { what: what.text };
      const by = text(a.by, BY_CAP);
      if (by.ok) action.by = by.text;
      else if (!by.absent) dropped++;
      actions.push(action);
    }
  } else if (raw.actions !== undefined && raw.actions !== null) {
    dropped++;
  }

  if (!summary.ok) return { letter: null, dropped };
  const letter: Letter = {
    ...(out.sender !== undefined && { sender: out.sender }),
    ...(out.subject !== undefined && { subject: out.subject }),
    ...(out.lang !== undefined && { lang: out.lang }),
    summary: summary.text,
    ...(out.deadline !== undefined && { deadline: out.deadline }),
    ...(out.amountDue !== undefined && { amountDue: out.amountDue }),
    actions,
  };
  return { letter, dropped };
}
