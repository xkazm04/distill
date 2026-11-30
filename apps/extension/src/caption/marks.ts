// Round 5, card 7 (r5-07): one system for every mark Distill puts on the page. Every feature that marks the page takes
// its look from here, so the marks belong together:
//
// - QUIET marks sit in the text, only while asked for (U-57, below): a claim to check is underlined in the text's own
//   colour (its line's style says its verdict once checked, never colour alone); a thing to do gets a fainter solid
//   line in the text's colour (actionLineCss; U-57 replaced the old wash of washFor, kept for the contrast table).
// - The ACTIVE mark says "here it is": Show me's flash, a tour's current step. Words get the full find-in-page colours
//   (Mark under MarkText, 19.6:1 in Chromium); a place without exact words (a fact, a contact block, a field) gets the
//   ring: a MarkText line inside a Mark line, so one of the two stands out on any background (at least 4.4:1).
// - NOTES (where a link goes, explain this word) share one box in closed shadow roots: NOTE_CSS.
//
// The marks' colours are CSS system colours or the text's own (Mark, MarkText, currentColor): they work on any page,
// follow forced colours, and carry no colour of Distill's own. The notes are Distill's own boxes, so (U-59) they wear
// the brand's card colours, light or dark by the person's setting, and fall back to system colours under forced
// colours. The numbers behind "works on any page" are computed by markContrast (docs/caption.md, "Round 5, r5-07").
import { composite, contrastRatio, parseColor, type Rgba } from "@distill/engine";
import { BRAND_DARK, BRAND_LIGHT } from "@distill/web/ui/theme/brand";

/** The verdicts of a checked claim (r2-02). */
export type Verdict = "supported" | "disputed" | "mixed" | "notFound";

/** A claim's underline by its state: unchecked dotted, then one style per verdict (distinct without colour). */
export type LineStyle = "dotted" | "solid" | "wavy" | "dashed" | "double";
export const CLAIM_LINE: Record<"unchecked" | Verdict, LineStyle> = {
  unchecked: "dotted",
  supported: "solid",
  disputed: "wavy",
  mixed: "dashed",
  notFound: "double",
};

/** Highlight priorities: the active mark paints over the quiet ones. */
export const QUIET_PRIORITY = 0;
export const ACTIVE_PRIORITY = 2;

/** The wash's strength (percent of Mark over the page): the strongest that keeps the text readable (washFor). */
export const WASH_MAX = 32;
export const WASH_MIN = 6;
/** The text under a wash must read at least this well, or (when the page's own text is fainter) as well as it did. */
export const WASH_TEXT_MIN = 4.5;

/** The quiet underline of a claim (in the text's own colour). */
export const underlineCss = (name: string, line: string): string =>
  `::highlight(${name}) { text-decoration: underline ${line}; text-decoration-thickness: 1.5px; text-underline-offset: 3px; }`;

/** The quiet wash of a thing to do, `pct` percent of Mark. */
export const washCss = (name: string, pct: number = WASH_MAX): string =>
  `::highlight(${name}) { background-color: color-mix(in srgb, Mark ${Math.round(pct)}%, transparent); }`;

/**
 * U-57 (D4): a thing to do is underlined, not washed: a solid 2 px line in the text's own colour at 60%, set 4 px off
 * the words, so it reads as quieter than a claim's line (full ink, its own style) and never covers the text. In the
 * text's colour, it follows forced colours and Dark page with no colour of Distill's.
 */
export const actionLineCss = (name: string): string =>
  `::highlight(${name}) { text-decoration: underline solid color-mix(in srgb, currentColor 60%, transparent); text-decoration-thickness: 2px; text-underline-offset: 4px; }`;

/** The active mark on words: the system's find-in-page colours. */
export const activeCss = (...names: string[]): string =>
  `${names.map((n) => `::highlight(${n})`).join(", ")} { background-color: Mark; color: MarkText; }`;

/** The active mark on a place: the ring (MarkText inside, Mark outside), under `selector`. */
export const ringCss = (selector: string): string =>
  `${selector} { outline: 3px solid Mark !important; outline-offset: 2px !important; box-shadow: 0 0 0 2px MarkText !important; }`;

/**
 * U-10: how low a note on the page may reach: just above Distill's strip as it is drawn now (two rows and 110 px on a
 * phone, taller with More open), else `room` above the window's end. A fixed allowance put the Explain offer under the
 * phone strip, where the strip took the press.
 */
export function noteFloor(doc: Document, win: Window, room: number): number {
  const strip = doc.querySelector("distill-caption")?.getBoundingClientRect();
  if (strip && strip.height > 0 && strip.top < win.innerHeight) return Math.min(strip.top - 8, win.innerHeight - 8);
  return win.innerHeight - room;
}

/**
 * Show me: words at `r` (window coordinates) into the upper third of the window, unless they are in sight already: in
 * the top half and above Distill's strip as drawn now. With More open the strip takes up to 60% of the window, so the
 * words then land just above it when the third is under it.
 */
export function bringAboveStrip(doc: Document, r: DOMRect): void {
  const win = doc.defaultView;
  if (!win) return;
  const floor = Math.min(win.innerHeight * 0.5, noteFloor(doc, win, 64));
  if (r.top >= 8 && r.bottom <= floor) return;
  const at = Math.max(8, Math.min(win.innerHeight / 3, floor - Math.min(r.height, floor / 2) - 16));
  const instant = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  win.scrollTo({ top: Math.max(0, r.top + win.scrollY - at), behavior: instant ? "auto" : "smooth" });
}

/** A note `h` tall: below the words (`below`, their bottom plus the gap) when it fits above `floor`, else above them
 *  (`above`, their top less the gap), and never lower than `floor` nor above the window's top. */
export function noteTop(below: number, above: number, h: number, floor: number): number {
  if (below + h <= floor) return below;
  return Math.max(4, Math.min(above - h, floor - h));
}

/** U-59: the brand colours a note on the page wears (the strip's own card, ink, line, focus and source-chip colours),
 *  light and dark. From the brand binding itself, so the note and the strip never drift apart. */
const NOTE_ROLES = ["--card", "--fg", "--muted", "--line", "--focus", "--chip-device"] as const;
const noteVars = (b: Record<string, string>): string => NOTE_ROLES.map((r) => `${r}: ${b[r]};`).join(" ");

/** The one shape of Distill's notes on the page (closed shadow roots, links.ts and explain.ts), in the Distill look
 *  (U-59): the brand's card with a 1 px line, radius 10, 14 px text, the source as the strip's chip; light or dark by
 *  the person's setting, system colours under forced colours. System fonts only: nothing is loaded, nothing goes out.
 *  `.title` (bold), `.line` (a line), `.warn`, `.src` (where it came from, a chip: data-src as the strip's), one kind
 *  of button. */
export const NOTE_CSS = `
:host { all: initial; }
.note { ${noteVars(BRAND_LIGHT)}
  box-sizing: border-box; max-width: 320px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 10px;
  background: var(--card); color: var(--fg); color-scheme: light; pointer-events: none;
  box-shadow: 0 4px 16px color-mix(in srgb, var(--fg) 18%, transparent);
  font: 14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; text-align: start; overflow-wrap: anywhere; }
@media (prefers-color-scheme: dark) { .note { ${noteVars(BRAND_DARK)} color-scheme: dark; } }
.title { font-weight: 700; font-size: 14px; }
.line { margin-top: 2px; }
.warn { font-weight: 600; }
.src { display: inline-flex; align-items: center; gap: 6px; min-height: 22px; padding: 0 8px; border-radius: 999px;
  font-size: 12px; font-weight: 600; line-height: 1.2; white-space: nowrap; color: var(--chip-device);
  background: color-mix(in srgb, currentColor 10%, transparent); }
.src::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: currentColor; flex: 0 0 auto; }
.src[data-src="none"] { color: var(--muted); }
.src[data-src="none"]::before { border-radius: 0; background: transparent; box-shadow: inset 0 0 0 1.5px currentColor; }
button { pointer-events: auto; min-height: 28px; padding: 3px 12px; border: 1px solid var(--line); border-radius: 8px;
  background: var(--card); color: var(--fg); font: inherit; font-weight: 600; cursor: pointer; }
button:hover { background: color-mix(in srgb, var(--fg) 8%, var(--card)); }
button:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
@media (forced-colors: active) {
  .note { background: Canvas; color: CanvasText; border-color: CanvasText; box-shadow: none; }
  .src, .src[data-src="none"] { color: CanvasText; background: none; border: 1px solid CanvasText; }
  button { background: ButtonFace; color: ButtonText; border-color: ButtonBorder; }
  button:focus-visible { outline-color: Highlight; }
}
`;

// ---- Contrast (pure) ----------------------------------------------------------------------------------------------

/** Chromium's system colours (the same in light and dark schemes; checked in the e2e): find-in-page yellow and black. */
export const CHROMIUM_MARK: Rgba = { r: 255, g: 255, b: 0, a: 1 };
export const CHROMIUM_MARK_TEXT: Rgba = { r: 0, g: 0, b: 0, a: 1 };

const mix = (top: Rgba, pct: number, under: Rgba): Rgba => composite({ ...top, a: pct / 100 }, under);

/**
 * The strongest wash (WASH_MIN..WASH_MAX percent of `mark`) under which `text` still reads at WASH_TEXT_MIN on `bg`, or
 * as well as it read without the wash when the page's own text is fainter than that. Light pages get the full wash; a
 * dark page with grey text gets a fainter one.
 */
export function washFor(bg: Rgba, text: Rgba, mark: Rgba = CHROMIUM_MARK): number {
  const own = contrastRatio(text, bg);
  const need = Math.min(WASH_TEXT_MIN, own);
  for (let pct = WASH_MAX; pct > WASH_MIN; pct -= 2) if (contrastRatio(text, mix(mark, pct, bg)) >= need) return pct;
  return WASH_MIN;
}

/** Every mark's contrast on one background with one text colour (WCAG ratios, 1 to 21). */
export interface MarkContrast {
  /** The page's own text on its background, for comparison. */
  text: number;
  /** A claim's underline: drawn in the text's colour. */
  underline: number;
  /** The wash's strength here, and the text on it. */
  wash: number;
  textOnWash: number;
  /** The active mark: MarkText on Mark, and the Mark fill against the page. */
  activeText: number;
  activeFill: number;
  /** The ring: the better of its two lines against the page. */
  ring: number;
}

export function markContrast(bg: Rgba, text: Rgba, mark: Rgba = CHROMIUM_MARK, markText: Rgba = CHROMIUM_MARK_TEXT): MarkContrast {
  const flatText = text.a < 1 ? composite(text, bg) : text;
  const wash = washFor(bg, flatText, mark);
  const r = (n: number) => Math.round(n * 100) / 100;
  return {
    text: r(contrastRatio(flatText, bg)),
    underline: r(contrastRatio(flatText, bg)),
    wash,
    textOnWash: r(contrastRatio(flatText, mix(mark, wash, bg))),
    activeText: r(contrastRatio(markText, mark)),
    activeFill: r(contrastRatio(mark, bg)),
    ring: r(Math.max(contrastRatio(markText, bg), contrastRatio(mark, bg))),
  };
}

// ---- The page's colours (DOM) ---------------------------------------------------------------------------------------

const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 };

/** What is behind `el`: its own and its ancestors' backgrounds over the canvas (white, or the browser's dark when the
 *  page asks only for a dark scheme). Null over a picture (a background image): no one colour is behind the words. */
export function backgroundBehind(el: Element): Rgba | null {
  const win = el.ownerDocument.defaultView;
  if (!win) return WHITE;
  if (onPicture(el)) return null;
  const layers: Rgba[] = [];
  for (let e: Element | null = el; e; e = e.parentElement) {
    const cs = win.getComputedStyle(e);
    const c = parseColor(cs.backgroundColor);
    if (/url\(|gradient\(/i.test(cs.backgroundImage ?? "")) return null;
    if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; }
  }
  const scheme = win.getComputedStyle(el.ownerDocument.documentElement).colorScheme ?? "";
  let bg: Rgba = /dark/.test(scheme) && !/light/.test(scheme) ? { r: 18, g: 18, b: 18, a: 1 } : WHITE;
  for (let i = layers.length - 1; i >= 0; i--) bg = composite(layers[i] as Rgba, bg);
  return bg;
}

const PICTURES = new Set(["img", "picture", "video", "canvas", "svg", "iframe"]);
/** Words laid over a picture that is not their background (text positioned over an <img>, as on Dymáček's front page):
 *  what is under the element's first line, looked up at that point. */
function onPicture(el: Element): boolean {
  const doc = el.ownerDocument;
  const r = el.getClientRects()[0];
  if (!r || typeof doc.elementsFromPoint !== "function") return false;
  const win = doc.defaultView;
  for (const under of doc.elementsFromPoint(r.left + Math.min(4, r.width / 2), r.top + r.height / 2)) {
    if (under === el || el.contains(under)) continue;
    if (under.contains(el)) {
      // One of its own boxes: an opaque background there is what the words sit on.
      const c = win ? parseColor(win.getComputedStyle(under).backgroundColor) : null;
      if (c && c.a >= 1) return false;
      continue;
    }
    if (PICTURES.has(under.localName)) return true;
  }
  return false;
}

/** The wash for these elements as the page shows them now: the faintest any of them needs (washFor). */
export function washOn(els: readonly Element[]): number {
  const win = els[0]?.ownerDocument.defaultView;
  if (!win) return WASH_MAX;
  // Mark is find-in-page yellow in Chromium in both schemes (the e2e checks it): no probe element is added to the page.
  const mark = CHROMIUM_MARK;
  let pct = WASH_MAX;
  for (const el of els.slice(0, 20)) {
    const text = parseColor(win.getComputedStyle(el).color);
    if (!text) continue;
    const bg = backgroundBehind(el);
    if (!bg) continue; // over a picture: the text there was made to read on it, the wash stays as it is
    pct = Math.min(pct, washFor(bg, text.a < 1 ? composite(text, bg) : text, mark));
  }
  return pct;
}

// ---- When the quiet marks show (U-57, owner D4) ---------------------------------------------------------------------
//
// The page is not decorated by default. The quiet marks are drawn only while the person asks for them: a claim's line
// while More shows the claims (Check), a thing to do's line while More shows the things to do, both while a tour runs.
// Show me's active mark is a moment of its own and always shows. One switch, "Keep marks on the page" (Settings, off
// by default, kept on this device under KEEP_MARKS_KEY), brings back the marks that stay while you read.

/** chrome.storage.local: true keeps the quiet marks on the page while you read. Device only. */
export const KEEP_MARKS_KEY = "distill:keepMarks";

/** What asks for the quiet marks now. */
export interface MarksView {
  /** "Keep marks on the page" is on. */
  keep: boolean;
  /** More shows the claims. */
  claims: boolean;
  /** More shows the things to do. */
  actions: boolean;
  /** A tour runs. */
  tour: boolean;
}

const view: MarksView = { keep: false, claims: false, actions: false, tour: false };

/** Whether the quiet marks of `kind` are drawn now. */
export const marksShown = (kind: "claims" | "actions"): boolean => view.keep || view.tour || view[kind];

/** Changes what asks for the marks; true when anything changed (the caller paints again). */
export function setMarksView(next: Partial<MarksView>): boolean {
  let changed = false;
  for (const k of Object.keys(next) as (keyof MarksView)[]) {
    const v = next[k];
    if (typeof v === "boolean" && view[k] !== v) { view[k] = v; changed = true; }
  }
  return changed;
}

/** What asks for the marks now (for the tests). */
export const marksView = (): Readonly<MarksView> => ({ ...view });

/** Close: nothing asks for the marks any more (the switch stays as kept). */
export function resetMarksView(): void {
  view.claims = false;
  view.actions = false;
  view.tour = false;
}
