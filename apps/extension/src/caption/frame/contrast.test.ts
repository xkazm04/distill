// r5-10: every colour pair the strip draws, computed from the theme roles (light and dark) the way the CSS mixes them
// (color-mix in srgb, a share of a role over the strip's card). Text needs 4.5:1 (WCAG 1.4.3); focus rings, the
// selected tab's bar, a switch and its track need 3:1 against what is around them (1.4.11). The same table is in
// docs/caption.md ("Round 5, r5-10"); `PRINT_CONTRAST=1 npx vitest run contrast` prints it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BRAND_DARK, BRAND_LIGHT } from "@distill/web/ui/theme/brand";
import type { ColorRole, ThemeBinding } from "@distill/web/ui/theme/roles";

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
/** color-mix(in srgb, a p%, b): each channel p of a and the rest of b (b opaque, or the card under a transparent mix). */
const mix = (a: Rgb, p: number, b: Rgb): Rgb => [0, 1, 2].map((i) => a[i]! * p + b[i]! * (1 - p)) as Rgb;
const lum = (c: Rgb) => {
  const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: Rgb, b: Rgb) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

/** The strip's ground (kit.css --k-surface): the card in light; in dark (U-27) a near-neutral night, 42% of a mix of the
 *  ground (84%) and the ink, over black. The test paints "--card" as this, so every pair is measured on what is drawn. */
const BLACK: Rgb = [0, 0, 0];
const SURFACE_DARK = { inner: 0.84, outer: 0.42 };
const toHex = (c: Rgb) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
export const stripTheme = (t: ThemeBinding, dark: boolean): ThemeBinding => dark
  ? { ...t, "--card": toHex(mix(mix(rgb(t["--bg"]), SURFACE_DARK.inner, rgb(t["--fg"])), SURFACE_DARK.outer, BLACK)) }
  : t;

/** A colour as the strip draws it: a role, or a share of a role over another colour (default: over the card). */
type Paint = ColorRole | { role: ColorRole; share: number; over?: Paint };
const paint = (t: ThemeBinding, p: Paint): Rgb =>
  typeof p === "string" ? rgb(t[p]) : mix(rgb(t[p.role]), p.share, paint(t, p.over ?? "--card"));

export interface Pair { what: string; fg: Paint; bg: Paint; min: 4.5 | 3 }

/** Every pair, from caption.css, kit.css, more.css, actions.css, tours.css, video.css and byline.css. */
export const STRIP_PAIRS: Pair[] = [
  { what: "Text on the strip (the line, More, every section)", fg: "--fg", bg: "--card", min: 4.5 },
  { what: "Quiet text (notes, the model line, counts, a row's second line)", fg: "--muted", bg: "--card", min: 4.5 },
  { what: "Text on a kit wash (a count, a status tag, a waiting bar's row)", fg: "--fg", bg: { role: "--fg", share: 0.09 }, min: 4.5 },
  { what: "Quiet text on a kit wash", fg: "--muted", bg: { role: "--fg", share: 0.09 }, min: 4.5 },
  { what: "A link drawn as a button (Call, Write: a.btn takes --fg, U-03)", fg: "--fg", bg: "--card", min: 4.5 },
  { what: "A button, a quiet button or a fact chip under the pointer (--k-wash)", fg: "--fg", bg: { role: "--fg", share: 0.09 }, min: 4.5 },
  { what: "An open button (More, aria-expanded: --k-wash-strong)", fg: "--fg", bg: { role: "--fg", share: 0.15 }, min: 4.5 },
  { what: "A part's tab, not chosen (quiet)", fg: "--muted", bg: "--card", min: 4.5 },
  { what: "A part's tab under the pointer", fg: "--fg", bg: { role: "--fg", share: 0.09 }, min: 4.5 },
  { what: "U-22: the edge of a button, a fact chip, the Ask box, a select (--k-edge, the full line)", fg: "--line", bg: "--card", min: 3 },
  { what: "The current row (a tour step, a chapter)", fg: "--fg", bg: { role: "--accent", share: 0.12 }, min: 4.5 },
  { what: "Primary button", fg: "--accent-fg", bg: "--accent", min: 4.5 },
  { what: "Primary button under the pointer", fg: "--accent-fg", bg: { role: "--accent", share: 0.86, over: "--fg" }, min: 4.5 },
  { what: "Where it ran: on this device", fg: "--chip-device", bg: "--card", min: 4.5 },
  { what: "Where it ran: in the cloud", fg: "--chip-cloud", bg: "--card", min: 4.5 },
  { what: "Made by your agent", fg: "--chip-agent", bg: "--card", min: 4.5 },
  { what: "U-24: no AI used, on its chip's tint", fg: "--muted", bg: { role: "--muted", share: 0.1 }, min: 4.5 },
  { what: "U-24: on this device, on its chip's tint", fg: "--chip-device", bg: { role: "--chip-device", share: 0.1 }, min: 4.5 },
  { what: "U-24: in the cloud, on its chip's tint", fg: "--chip-cloud", bg: { role: "--chip-cloud", share: 0.1 }, min: 4.5 },
  { what: "U-24: your agent, on its chip's tint", fg: "--chip-agent", bg: { role: "--chip-agent", share: 0.1 }, min: 4.5 },
  { what: "A disputed claim's verdict", fg: "--warn-fg", bg: "--warn-bg", min: 4.5 },
  { what: "A mixed verdict, the ask-the-web note", fg: "--fg", bg: "--note-bg", min: 4.5 },
  { what: "Quiet text on a note", fg: "--muted", bg: "--note-bg", min: 4.5 },
  { what: "Typed text in the Ask box", fg: "--fg", bg: "--bg", min: 4.5 },
  { what: "The Ask box's hint (placeholder)", fg: "--muted", bg: "--bg", min: 4.5 },
  { what: "Focus ring (3 px, drawn 2 px off the control, so always on the card)", fg: "--focus", bg: "--card", min: 3 },
  { what: "The chosen tab's bar, a switch turned on", fg: "--accent", bg: "--card", min: 3 },
  { what: "A switch turned off: its edge against the strip", fg: "--line", bg: "--card", min: 3 },
  { what: "A switch turned off: its knob on the track", fg: "--muted", bg: { role: "--fg", share: 0.12 }, min: 3 },
  { what: "A switch turned on: its knob on the track", fg: "--accent-fg", bg: "--accent", min: 3 },
];

const STATES: [string, ThemeBinding][] = [["light", stripTheme(BRAND_LIGHT, false)], ["dark", stripTheme(BRAND_DARK, true)]];

describe("the strip's colour pairs, from the theme roles", () => {
  for (const [name, theme] of STATES) {
    it.each(STRIP_PAIRS.map((p) => [p.what, p] as const))(`${name}: %s`, (_w, p) => {
      const c = ratio(paint(theme, p.fg), paint(theme, p.bg));
      expect(c, `${p.what}: ${c.toFixed(2)}:1, needs ${p.min}:1`).toBeGreaterThanOrEqual(p.min);
    });
  }

  it("prints the table for docs/caption.md (PRINT_CONTRAST=1)", () => {
    if (!process.env.PRINT_CONTRAST) return;
    const show = (p: Paint): string => typeof p === "string" ? p : `${p.role} ${Math.round(p.share * 100)}% over ${p.over ? show(p.over) : "--card"}`;
    const rows = STRIP_PAIRS.map((p) => {
      const [l, d] = STATES.map(([, t]) => ratio(paint(t, p.fg), paint(t, p.bg)).toFixed(2));
      return `| ${p.what} | \`${show(p.fg)}\` on \`${show(p.bg)}\` | ${p.min}:1 | ${l} | ${d} |`;
    });
    console.log(["| Pair | Roles | Needs | Light | Dark |", "| --- | --- | --- | --- | --- |", ...rows].join("\n"));
  });
});

// U-03: a link drawn as a button keeps the strip's ink. Without its own colour an <a class="btn"> is the browser's link
// blue (#0000EE), 1.58:1 on the dark strip; the pairs above only hold if the CSS really paints it with the roles.
describe("links drawn as buttons", () => {
  const css = readFileSync(join(__dirname, "caption.css"), "utf8");
  const rule = (sel: RegExp) => css.match(new RegExp(`${sel.source}[^{]*\\{([^}]*)\\}`))?.[1] ?? "";
  it("a.btn and a.btn:visited take --fg; a primary one its lettering", () => {
    expect(rule(/a\.btn, a\.btn:visited/)).toMatch(/color:\s*var\(--fg\)/);
    expect(rule(/a\.btn\.primary, a\.btn\.primary:visited/)).toMatch(/color:\s*var\(--accent-fg\)/);
  });
});

// U-22 and U-27: the numbers above are the CSS's. The dark ground is the mix the test paints, and the edge of anything
// pressable or typed into is the full line, never a thinned one.
describe("the strip's surfaces in kit.css", () => {
  const kit = readFileSync(join(__dirname, "kit.css"), "utf8");
  const strip = ["caption.css", "more.css"].map((f) => readFileSync(join(__dirname, f), "utf8")).join("\n");
  it("the dark ground is the mix the pairs are measured on", () => {
    const pct = (n: number) => `${Math.round(n * 100)}%`;
    expect(kit).toContain(`:root[data-scheme="dark"] {\n  --k-surface: color-mix(in srgb, color-mix(in srgb, var(--bg) ${pct(SURFACE_DARK.inner)}, var(--fg)) ${pct(SURFACE_DARK.outer)}, black);`);
    expect(kit).toMatch(/--k-surface:\s*var\(--card\);/);
  });
  it("draws the edge of a control with the full line", () => {
    expect(kit).toMatch(/--k-edge:\s*var\(--line\);/);
    for (const sel of [/\n\.btn \{/, /\n\.ask-input \{/, /\n\.field select \{/, /\n\.fact-in \{/]) {
      const body = strip.match(new RegExp(`${sel.source}([^}]*)\\}`))?.[1] ?? "";
      expect(body, sel.source).toMatch(/border: 1px solid var\(--k-edge\)/);
    }
  });
  it("prints the dark ground (PRINT_CONTRAST=1)", () => {
    if (process.env.PRINT_CONTRAST) console.log(`dark strip ground: ${stripTheme(BRAND_DARK, true)["--card"]}`);
  });
});
