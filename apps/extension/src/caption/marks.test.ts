// r5-07: one mark system. The pure parts: the CSS every feature takes, the verdict styles, the wash and the contrast of
// every mark on light, dark and Dark-page backgrounds.
import { describe, expect, it } from "vitest";
import type { Rgba } from "@distill/engine";
import { BRAND_DARK, BRAND_LIGHT } from "@distill/web/ui/theme/brand";
import {
  actionLineCss, activeCss, backgroundBehind, CLAIM_LINE, marksShown, marksView, resetMarksView, setMarksView, markContrast, NOTE_CSS, noteFloor, noteTop, ringCss, underlineCss, WASH_MAX, WASH_MIN, WASH_TEXT_MIN, washCss, washFor, washOn,
} from "./marks";

const rgb = (r: number, g: number, b: number): Rgba => ({ r, g, b, a: 1 });
/** Backgrounds and text the marks meet: a light article, a page dark already, a page Dark page darkened (dark.ts makes
 *  white about #181a1b and keeps light text at >= 4.5:1), and a dark page with grey text (the hard case for a wash). */
const PAGES: Record<string, { bg: Rgba; text: Rgba }> = {
  light: { bg: rgb(255, 255, 255), text: rgb(34, 34, 34) },
  dark: { bg: rgb(18, 18, 18), text: rgb(230, 230, 230) },
  darkPage: { bg: rgb(24, 26, 27), text: rgb(232, 230, 227) },
  darkGrey: { bg: rgb(30, 30, 30), text: rgb(150, 150, 150) },
};

describe("the marks' CSS", () => {
  it("uses system colours only, never a colour literal", () => {
    const all = [underlineCss("x", "dotted"), washCss("x", 20), actionLineCss("x"), activeCss("a", "b"), ringCss("[x]")].join("\n");
    expect(all).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
    expect(activeCss("a", "b")).toBe("::highlight(a), ::highlight(b) { background-color: Mark; color: MarkText; }");
    expect(ringCss("[x]")).toContain("solid Mark");
    expect(ringCss("[x]")).toContain("MarkText");
    expect(washCss("x", 18)).toContain("Mark 18%");
  });

  it("the notes wear the brand's card colours light and dark (U-59), system colours under forced colours, no font loaded", () => {
    for (const b of [BRAND_LIGHT, BRAND_DARK]) for (const role of ["--card", "--fg", "--line", "--chip-device"] as const) {
      expect(NOTE_CSS).toContain(`${role}: ${b[role]};`);
    }
    expect(NOTE_CSS).toContain("@media (prefers-color-scheme: dark)");
    expect(NOTE_CSS).toMatch(/@media \(forced-colors: active\)[\s\S]*Canvas/);
    expect(NOTE_CSS).toContain("border-radius: 10px");
    expect(NOTE_CSS).toContain("font: 14px/");
    expect(NOTE_CSS).not.toMatch(/@font-face|url\(/);
  });

  it("gives every claim state its own line style: verdicts are told apart without colour", () => {
    const styles = Object.values(CLAIM_LINE);
    expect(new Set(styles).size).toBe(styles.length);
    expect(underlineCss("distill-claim-disputed", CLAIM_LINE.disputed)).toContain("underline wavy");
  });
});

describe("washFor", () => {
  it("is full on a light page and fainter on a dark page with grey text", () => {
    expect(washFor(PAGES.light!.bg, PAGES.light!.text)).toBe(WASH_MAX);
    const grey = washFor(PAGES.darkGrey!.bg, PAGES.darkGrey!.text);
    expect(grey).toBeLessThan(WASH_MAX);
    expect(grey).toBeGreaterThanOrEqual(WASH_MIN);
  });

  it("never lets the wash push readable text below 4.5:1", () => {
    for (const [name, p] of Object.entries(PAGES)) {
      const c = markContrast(p.bg, p.text);
      if (c.text >= WASH_TEXT_MIN) expect(c.textOnWash, name).toBeGreaterThanOrEqual(WASH_TEXT_MIN);
    }
  });
});

describe("washOn (the page as it looks)", () => {
  it("weighs the wash on the colours behind the words, and leaves words over a picture out", () => {
    document.body.innerHTML = `<div id="d" style="background-color: rgb(30, 30, 30)"><p id="g" style="color: rgb(150, 150, 150)">grey</p></div>
      <div style="background-image: url(x.png)"><p id="pic" style="color: rgb(0, 0, 0)">on a picture</p></div>
      <p id="w" style="color: rgb(34, 34, 34)">light</p>`;
    const el = (id: string) => document.getElementById(id) as Element;
    expect(backgroundBehind(el("pic"))).toBeNull();
    expect(washOn([el("w")])).toBe(WASH_MAX);
    expect(washOn([el("pic")])).toBe(WASH_MAX);
    expect(washOn([el("w"), el("g"), el("pic")])).toBe(washFor(PAGES.darkGrey!.bg, PAGES.darkGrey!.text));
    document.body.innerHTML = "";
  });
});

describe("markContrast", () => {
  it("keeps the active mark and the ring readable on every background", () => {
    for (const [name, p] of Object.entries(PAGES)) {
      const c = markContrast(p.bg, p.text);
      expect(c.activeText, name).toBeGreaterThan(19);
      // One of the ring's two lines (MarkText, Mark) stands out at >= 4.4:1 on any background.
      expect(c.ring, name).toBeGreaterThanOrEqual(4.4);
      expect(c.underline, name).toBe(c.text);
    }
  });

  it("finds the worst background for the ring near mid grey, still above 4.4:1", () => {
    let worst = 21;
    for (let v = 0; v <= 255; v += 5) worst = Math.min(worst, markContrast(rgb(v, v, v), rgb(0, 0, 0)).ring);
    expect(worst).toBeGreaterThanOrEqual(4.4);
  });
});

// U-10: a note on the page (Explain, a link's note) stays clear of the strip as it is really drawn, on a phone too.
describe("where a note on the page goes", () => {
  it("below the words when it fits above the strip, else above them, never under the strip nor off the top", () => {
    expect(noteTop(300, 270, 60, 726)).toBe(300);
    // Words at y 700 on a 844 px phone with a 110 px strip (floor 726): the offer goes above them.
    expect(noteTop(726, 694, 40, 726)).toBe(654);
    // A note taller than the room above the words: at the top, not off screen.
    expect(noteTop(200, 20, 120, 300)).toBe(4);
    // Words under the strip (scrolled there): the note sits just above the strip, not beside the hidden words.
    expect(noteTop(800, 790, 40, 726)).toBe(686);
  });
  it("the floor is the strip's top as drawn, else a fixed room above the window's end", () => {
    const win = { innerHeight: 844 } as Window;
    const doc = document.implementation.createHTMLDocument("t");
    expect(noteFloor(doc, win, 64)).toBe(780);
    const strip = doc.createElement("distill-caption");
    strip.getBoundingClientRect = () => ({ top: 734, height: 110, bottom: 844, left: 0, right: 390, width: 390, x: 0, y: 734, toJSON: () => ({}) });
    doc.body.append(strip);
    expect(noteFloor(doc, win, 64)).toBe(726);
  });
});

describe("when the quiet marks show (U-57, D4)", () => {
  it("none by default; a list's marks while it shows, both while a tour runs or the switch is on; close resets", () => {
    resetMarksView();
    setMarksView({ keep: false });
    expect([marksShown("claims"), marksShown("actions")]).toEqual([false, false]);
    expect(setMarksView({ claims: true })).toBe(true);
    expect([marksShown("claims"), marksShown("actions")]).toEqual([true, false]);
    expect(setMarksView({ claims: true })).toBe(false); // nothing changed: nothing to paint again
    setMarksView({ claims: false, actions: true });
    expect([marksShown("claims"), marksShown("actions")]).toEqual([false, true]);
    setMarksView({ actions: false, tour: true });
    expect([marksShown("claims"), marksShown("actions")]).toEqual([true, true]);
    resetMarksView();
    expect([marksShown("claims"), marksShown("actions")]).toEqual([false, false]);
    setMarksView({ keep: true });
    expect([marksShown("claims"), marksShown("actions")]).toEqual([true, true]);
    resetMarksView();
    expect(marksView().keep).toBe(true); // the switch is the person's: close keeps it
    setMarksView({ keep: false });
  });
  it("a thing to do is a line under the words in the text's own colour, never a fill", () => {
    const css = actionLineCss("distill-action");
    expect(css).toContain("text-decoration: underline solid");
    expect(css).toContain("currentColor");
    expect(css).not.toContain("background");
  });
});
