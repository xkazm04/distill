// r5-03 the first line: the sentence, the chips (each opening its part of More), and what fits in the room.
import { describe, expect, it } from "vitest";
import type { ClutterItem } from "@distill/engine";
import type { CleanReport } from "../../messages";
import { chips, fit, sentence, spokenStatus, type LineInput } from "./lineParts";

const item = (id: string, kind: ClutterItem["kind"] = "ad"): ClutterItem => ({ id, kind, label: `${kind} ${id}` } as ClutterItem);
const report = (over: Partial<CleanReport> = {}): CleanReport => ({
  items: [item("1"), item("2"), item("3")], restored: [], lang: "en", kind: "article", unlockedScroll: false, langFrom: "page",
  widened: 0, comfort: 0, calm: { media: 0, motion: 0 }, unstuck: 0, tables: 0, ...over,
});
const input = (over: Partial<LineInput> = {}): LineInput => ({
  report: report(), translate: { phase: "idle", showingSource: false }, plain: { phase: "idle" }, claims: 0, actions: 0, byline: null,
  reader: "en", now: new Date("2026-11-23T12:00:00Z"), ...over,
});

describe("sentence", () => {
  it("says the page was cleaned, and in which language it now reads", () => {
    expect(sentence(input())).toEqual({ long: "Page cleaned", short: "Cleaned" });
    expect(sentence(input({ report: report({ lang: "cs" }), translate: { phase: "done", from: "cs", to: "en", showingSource: false } })))
      .toEqual({ long: "Cleaned · in English", short: "In English" });
    expect(sentence(input({ report: report({ lang: "cs" }) })).long).toBe("Cleaned · page in Czech");
  });
  it("puts plain words first, then a translation in progress or failed", () => {
    expect(sentence(input({ plain: { phase: "on" } })).long).toBe("Showing plain words");
    expect(sentence(input({ report: report({ lang: "cs" }), translate: { phase: "translating", from: "cs", showingSource: false } })).long).toBe("Translating from Czech...");
    expect(sentence(input({ report: report({ lang: "cs" }), translate: { phase: "failed", from: "cs", showingSource: false } })).short).toBe("Not translated");
  });
  it("U-64: says a failed translation failed, with its reason, and marks it as a failure", () => {
    const s = sentence(input({ report: report({ lang: "cs" }), translate: { phase: "failed", from: "cs", problem: "the AI is busy right now", showingSource: false } }));
    expect(s).toEqual({ long: "Not translated: the AI is busy", short: "Not translated", failed: true });
    expect(sentence(input()).failed).toBeUndefined();
  });
  it("says when the cookie banner was all there was", () => {
    expect(sentence(input({ report: report({ items: [item("c", "cookie")], consent: "rejected" }) })).long).toBe("Cookies rejected · nothing else to remove");
    expect(sentence(input({ report: report({ items: [] }) })).long).toBe("Nothing to remove");
  });
  it("says it is still cleaning, or what went wrong", () => {
    expect(sentence(input({ report: null })).long).toBe("Cleaning the page...");
    expect(sentence(input({ report: null, problem: "The page did not answer." })).long).toBe("The page did not answer.");
  });
});

describe("chips", () => {
  it("gives each other fact a chip with its number, the part and the section it opens, most useful first (U-50)", () => {
    const c = chips(input({
      report: report({ restored: ["1"], consent: "rejected", calm: { media: 3, motion: 0 } }), claims: 6, actions: 4,
      byline: { from: "data", published: "2023-01-10", updated: "2026-11-20" } as LineInput["byline"],
    }));
    expect(c.map((x) => [x.text, x.part, x.section])).toEqual([
      ["4 to do", "do", "cap-actions"], ["6 claims", "check", "cap-claims"], ["published 3 years ago", "page", "cap-byline"],
      ["2 removed", "changes", "cap-removed"], ["cookies rejected", "changes", "cap-consent-section"], ["paused 3 videos", "changes", "cap-calm"],
    ]);
    expect(c.find((x) => x.id === "removed")?.title).toContain("1 shown again");
  });
  it("shows no date chip when the page was not updated well after it was published", () => {
    expect(chips(input({ byline: { from: "data", published: "2026-11-01", updated: "2026-11-03" } as LineInput["byline"] })).map((x) => x.id)).toEqual(["removed"]);
  });
  it("does not repeat the cookie banner when the sentence already says it", () => {
    expect(chips(input({ report: report({ items: [item("c", "cookie")], consent: "rejected" }) }))).toEqual([]);
  });
  it("has no chips while cleaning or after a problem", () => {
    expect(chips(input({ report: null }))).toEqual([]);
  });
});

describe("spokenStatus (U-67)", () => {
  const say = (over: Partial<LineInput>, source?: string) => { const i = input(over); return spokenStatus(sentence(i), chips(i), source); };
  it("is one line from what the eye reads: the sentence, every fact (without Open ...), then where the AI ran", () => {
    expect(say({ report: report({ restored: ["1"], consent: "rejected", calm: { media: 1, motion: 0 } }), claims: 6, actions: 1 }, "On this device"))
      .toBe("Page cleaned. 1 thing this page asks of you. 6 claims to check. 2 distractions removed, 1 shown again. "
        + "The cookie banner's own reject button was pressed for you. 1 video paused. On this device.");
    expect(say({ report: report({ lang: "cs" }), translate: { phase: "done", from: "cs", to: "en", showingSource: false } }, "In the cloud"))
      .toBe("Cleaned · in English. 3 distractions removed. In the cloud.");
  });
  it("never says Open, and ends each piece once", () => {
    const s = say({ claims: 2, actions: 3 }, "No AI used");
    expect(s).not.toMatch(/Open /);
    expect(s).not.toMatch(/\.\./);
  });
  it("while cleaning or after a problem: the sentence alone", () => {
    expect(say({ report: null })).toBe("Cleaning the page...");
    expect(say({ report: null, problem: "The page did not answer." })).toBe("The page did not answer.");
  });
});

describe("fit", () => {
  const w = { long: 120, short: 60, chips: [80, 70, 90], plus: 30, gap: 6 };
  it("U-50: shows one chip at most, however much room there is; the rest fold into +n more", () => {
    expect(fit(2000, w)).toEqual({ short: false, shown: 1 });
    expect(fit(500, { ...w, chips: [80] })).toEqual({ short: false, shown: 1 });
  });
  it("on a wide strip, folds the chip before the sentence shortens, never cutting one", () => {
    // long 120, one chip 86, the +2 chip 36: 242 px
    expect(fit(242, w)).toEqual({ short: false, shown: 1 });
    // long 120 and +3 alone: 156 px
    expect(fit(200, w)).toEqual({ short: false, shown: 0 });
    expect(fit(150, w)).toEqual({ short: true, shown: 0 });
  });
  it("U-60: on a phone, no chip at all: every fact is in +n more, and the sentence shortens when the room is small", () => {
    expect(fit(320, w, true)).toEqual({ short: false, shown: 0 });
    expect(fit(100, w, true)).toEqual({ short: true, shown: 0 });
  });
  it("U-60: with no room for +n more beside the short sentence, the facts stay in More (never cut)", () => {
    expect(fit(80, w, true)).toEqual({ short: true, shown: 0, plus: false });
    expect(fit(80, { ...w, chips: [] }, true)).toEqual({ short: true, shown: 0 });
    // Not even the short sentence: nothing of the line is cut, the sentence is read out and in the line's title.
    expect(fit(40, w, true)).toEqual({ short: true, shown: 0, plus: false, bare: true });
  });
});
