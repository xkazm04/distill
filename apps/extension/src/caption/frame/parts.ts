// Round 5, r5-02: More in parts behind one small tab row, and which part opens first. U-04 (owner D3, 2026-11-29): no
// part is remembered per site any more. Every demo page shares one origin, so one click on What was removed made every
// later page open there instead of on its best part; More now always opens on the part with the most to say, and a chip
// still opens its own part. U-51 (owner D2, 2026-11-29): four parts, not five: This page (ask, gist, facts), To do
// (actions and contacts, the form, tours), Check (claims) and Changes (what Distill did here: the removed list first,
// then the switches that were Settings). Tested in parts.test.ts.

/** The parts of More, in tab order. */
export type Part = "page" | "do" | "check" | "changes";
export const PARTS: readonly Part[] = ["page", "do", "check", "changes"];

/** The tab's words; `short` at phone width, where the four tabs share 320 px. */
export const PART_LABEL: Record<Part, { long: string; short: string }> = {
  page: { long: "This page", short: "Page" },
  do: { long: "To do", short: "To do" },
  check: { long: "Check", short: "Check" },
  changes: { long: "Changes", short: "Changes" },
};

export const isPart = (v: unknown): v is Part => typeof v === "string" && (PARTS as readonly string[]).includes(v);

/** What the page holds, for the part More opens on. */
export interface PartSignals {
  /** Claims found by the model and kept (r2-01). */
  claims: number;
  /** The model is still looking for claims (More opened before the answer): an article opens on Check meanwhile,
   *  and falls back to This page if none are found (the part then has nothing in it). */
  claimsComing?: boolean;
  /** The page is an article (claims matter most there). */
  article: boolean;
  /** Things the page asks of the reader (r3-09). */
  actions: number;
  /** The things to do are still being read. */
  actionsComing?: boolean;
  /** A form or a letter (PageKind). */
  formOrLetter: boolean;
}

/** The part with the most to say: Check when claims were found on an article; To do on a form or letter with things
 *  to do; otherwise This page. */
export function defaultPart(s: PartSignals): Part {
  if (s.article && (s.claims > 0 || s.claimsComing)) return "check";
  if (s.formOrLetter && (s.actions > 0 || s.actionsComing)) return "do";
  return "page";
}

/**
 * The part to show: the default when it has something in it, else the first part with something in it (Changes
 * nearly always has: the switches).
 */
export function pickPart(filled: readonly Part[], preferred: Part): Part {
  if (filled.includes(preferred)) return preferred;
  return PARTS.find((p) => filled.includes(p)) ?? "changes";
}

/** The next tab for a key on the tab row (arrows wrap; Home and End go to the ends), or null for any other key. */
export function nextTab(filled: readonly Part[], current: Part, key: string): Part | null {
  if (!filled.length) return null;
  const i = Math.max(0, filled.indexOf(current));
  switch (key) {
    case "ArrowRight": return filled[(i + 1) % filled.length] ?? null;
    case "ArrowLeft": return filled[(i - 1 + filled.length) % filled.length] ?? null;
    case "Home": return filled[0] ?? null;
    case "End": return filled[filled.length - 1] ?? null;
    default: return null;
  }
}
