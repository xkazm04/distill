// UI wave D: the strip's row, pure parts (tested in rowParts.test.ts). U-50: which ONE contextual action the row offers.
// U-67 (EF-26): the key that toggles Original while focus is in the strip.

/** U-50: the row's one contextual action, by what the page needs now (the first that applies):
 *  retry   a failed translation that trying again can help (U-64),
 *  guide   a form in another language than the reader's: "Guide me in English" (owner D1),
 *  keep    a translation shows (or is held): Keep <language> / Show <language>,
 *  form    a form in the reader's language: the next empty field,
 *  video   else Skip sponsor, while a sponsor part plays (nothing otherwise). */
export type Contextual = "retry" | "guide" | "keep" | "form" | "video";

export function contextual(s: { failedRetry: boolean; form: boolean; foreign: boolean; translationShown: boolean }): Contextual {
  if (s.failedRetry) return "retry";
  if (s.form && s.foreign) return "guide";
  if (s.translationShown) return "keep";
  if (s.form) return "form";
  return "video";
}

/** U-67: O toggles Original from anywhere in the strip, never while typing in a box or with a modifier held. */
export const ORIGINAL_KEY = "o";

export function isOriginalKey(e: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey">, target: { tagName?: string; isContentEditable?: boolean } | null): boolean {
  if (e.key.toLowerCase() !== ORIGINAL_KEY || e.ctrlKey || e.metaKey || e.altKey) return false;
  const tag = target?.tagName;
  return !(tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable);
}
