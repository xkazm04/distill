// Round 5, r5-03: the strip's first line as a short sentence plus small chips. The sentence says the most important
// thing ("Cleaned · in English"); every other fact is a chip with a number that opens More on its part. This is what
// the eye reads, and (U-67, spokenStatus) what a screen reader hears, as one line. The full status text (status.ts)
// stays in the unseen cap-status element for the line's title and the e2e specs, no longer read out.
// Pure: tested in lineParts.test.ts.
import { bylineAgo, bylineDay, type Byline } from "@distill/engine";
import type { CleanReport } from "../../messages";
import type { Part } from "./parts";
import type { PlainState } from "./Plain";
import { langName } from "./status";
import type { TranslateState } from "./Translate";

/** The sentence, and the shorter one used first when the line runs out of room (a phone). `failed`: a run failed, so
 *  the line is drawn as a failure (the kit's alert icon before it, U-64), never like a success. */
export interface Sentence { long: string; short: string; failed?: true }

/** One fact as a chip: its words (a number first where there is one), the part of More it opens, the section of that
 *  part it is about (U-65: scrolled to and washed a moment), a longer title. */
export interface FactChip { id: string; text: string; part: Part; section: string; title: string }

export interface LineInput {
  report: CleanReport | null;
  problem?: string | null;
  translate: Pick<TranslateState, "phase" | "from" | "to" | "problem" | "showingSource">;
  plain: Pick<PlainState, "phase">;
  claims: number;
  actions: number;
  byline: Byline | null;
  now?: Date;
  /** The reader's language ("en"). */
  reader?: string;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const primary = (lang: string): string => lang.split("-")[0]?.toLowerCase() || "und";
/** "the AI is busy right now" -> "the AI is busy": the reason as the line says it (the status keeps it whole). */
const shortWhy = (problem: string | undefined): string =>
  (problem ?? "something went wrong").replace(/\.$/, "").replace(/ right now$/, "");

/** The sentence: what matters most on this page now. */
export function sentence(i: LineInput): Sentence {
  if (i.problem) return { long: i.problem, short: "Something went wrong" };
  const r = i.report;
  if (!r) return { long: "Cleaning the page...", short: "Cleaning..." };
  const t = i.translate;
  const from = langName(t.from ?? primary(r.lang));
  const reader = langName(t.to ?? i.reader ?? "en");
  const cleaned = r.items.length > 0;
  const onlyCookies = r.consent === "rejected" && r.items.every((it) => it.kind === "cookie");
  if (i.plain.phase === "working") return { long: "Rewriting in plain words...", short: "Rewriting..." };
  if (i.plain.phase === "on") return { long: "Showing plain words", short: "Plain words" };
  if (i.plain.phase === "failed") return { long: "Not rewritten in plain words", short: "Not rewritten", failed: true };
  if (t.phase === "translating") return { long: `Translating from ${from}...`, short: "Translating..." };
  // U-64 (EF-20): a failed run says so with its reason ("Not translated: the AI is busy"), drawn as a failure.
  if (t.phase === "failed") return { long: `Not translated: ${shortWhy(t.problem)}`, short: "Not translated", failed: true };
  if (t.phase === "done" && !t.showingSource) return cleaned ? { long: `Cleaned · in ${reader}`, short: `In ${reader}` } : { long: `In ${reader} · nothing to remove`, short: `In ${reader}` };
  if (onlyCookies) return { long: "Cookies rejected · nothing else to remove", short: "Cookies rejected" };
  const lang = primary(r.lang);
  const foreign = lang !== "und" && lang !== primary(i.reader ?? "en");
  if (foreign) return cleaned ? { long: `Cleaned · page in ${langName(lang)}`, short: "Cleaned" } : { long: `Page in ${langName(lang)} · nothing to remove`, short: `In ${langName(lang)}` };
  return cleaned ? { long: "Page cleaned", short: "Cleaned" } : { long: "Nothing to remove", short: "Nothing to remove" };
}

/**
 * The chips, most useful first (U-50, EF-2): to do, claims, the date, removed, cookies, paused videos. The line shows
 * the first one at most; the rest fold into "+n more" (FirstLine).
 */
export function chips(i: LineInput): FactChip[] {
  const r = i.report;
  if (!r || i.problem) return [];
  const out: FactChip[] = [];
  const removed = r.items.length - r.restored.length;
  const onlyCookies = r.consent === "rejected" && r.items.every((it) => it.kind === "cookie");
  if (i.actions > 0) out.push({ id: "actions", text: `${i.actions} to do`, part: "do", section: "cap-actions", title: `${plural(i.actions, "thing", "things")} this page asks of you. Open To do.` });
  if (i.claims > 0) out.push({ id: "claims", text: plural(i.claims, "claim", "claims"), part: "check", section: "cap-claims", title: `${plural(i.claims, "claim", "claims")} to check. Open Check.` });
  const date = dateChip(i.byline, i.now ?? new Date());
  if (date) out.push(date);
  if (removed > 0 && !onlyCookies) {
    const back = r.restored.length ? `, ${r.restored.length} shown again` : "";
    out.push({ id: "removed", text: `${removed} removed`, part: "changes", section: "cap-removed", title: `${plural(removed, "distraction", "distractions")} removed${back}. Open Changes.` });
  }
  if (r.consent === "rejected" && !onlyCookies) out.push({ id: "cookies", text: "cookies rejected", part: "changes", section: "cap-consent-section", title: "The cookie banner's own reject button was pressed for you. Open Changes." });
  if (r.calm.media) out.push({ id: "videos", text: `paused ${plural(r.calm.media, "video", "videos")}`, part: "changes", section: "cap-calm", title: `${plural(r.calm.media, "video", "videos")} paused. Open Changes.` });
  return out;
}

/** "published 3 years ago", when the page was updated well after it was published (the byline's own rule). */
function dateChip(b: Byline | null, now: Date): FactChip | null {
  if (!b?.published || !b.updated) return null;
  const p = bylineDay(b.published);
  const u = bylineDay(b.updated);
  if (p === undefined || u === undefined || u - p <= 7) return null;
  return { id: "date", text: `published ${bylineAgo(p, now)}`, part: "page", section: "cap-byline", title: `Published ${bylineAgo(p, now)}, updated ${bylineAgo(u, now)}. Open This page.` };
}

/**
 * U-67 (EF-27): the strip's status as ONE line for a screen reader, built from what the eye reads: the sentence, every
 * fact chip (its title, less the "Open ..." that only a button needs; the folded ones too, which the eye reaches through
 * "+n more"), then where the AI ran (the source chip's words). "Page cleaned. 6 claims to check. 7 distractions
 * removed. On this device."
 */
export function spokenStatus(s: Sentence, facts: readonly FactChip[], source?: string): string {
  const end = (t: string) => (/[.!?…]$/.test(t) ? t : `${t}.`);
  const parts = [s.long, ...facts.map((c) => c.title.replace(/\s*Open [^.]+\.$/, "")), source ?? ""];
  return parts.map((p) => p.trim()).filter(Boolean).map(end).join(" ");
}

/** Widths measured in the strip (px). */
export interface LineWidths { long: number; short: number; chips: number[]; plus: number; gap: number }

/** U-50: the line shows at most this many fact chips on a wide strip; U-60: none on a phone (they fold into "+n more"). */
export const MAX_CHIPS = 1;

/**
 * What fits in `room` px, a chip shown whole or folded into "+n more", never cut. At most one chip is shown (none on a
 * phone, where every fact is in "+n more"). First the long sentence with its chip; on a wide strip the chip folds
 * before the sentence shortens, on a phone the sentence shortens first.
 */
export interface LineFit { short: boolean; shown: number; plus?: false; bare?: true }

export function fit(room: number, w: LineWidths, phone = false): LineFit {
  const n = w.chips.length;
  const most = Math.min(n, phone ? 0 : MAX_CHIPS);
  const row = (sentenceW: number, k: number) =>
    sentenceW + w.chips.slice(0, k).reduce((s, c) => s + c + w.gap, 0) + (k < n ? w.plus + w.gap : 0);
  if (!phone) for (let k = most; k >= 0; k--) if (row(w.long, k) <= room) return { short: false, shown: k };
  if (phone && row(w.long, 0) <= room) return { short: false, shown: 0 };
  for (let k = most; k >= 0; k--) if (row(w.short, k) <= room) return { short: true, shown: k };
  // Not even "+n more" beside the short sentence (a phone's one row): the facts stay in More, counted on its tabs.
  const noPlus: LineFit = n ? { short: true, shown: 0, plus: false } : { short: true, shown: 0 };
  if (w.short <= room) return noPlus;
  // Not even the short sentence (a 320 px window): the line keeps the mark, the source chip, More and Original; the
  // sentence is still read out (the status) and is the line's title.
  return { ...noPlus, bare: true };
}
