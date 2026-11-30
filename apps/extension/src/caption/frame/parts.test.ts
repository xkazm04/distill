// r5-02 More in parts: which part opens, the tab keys. r5-08: where a let-go sheet settles. U-04: nothing remembered.
// U-51 (owner D2): four parts.
import { describe, expect, it } from "vitest";
import * as parts from "./parts";
import { defaultPart, nextTab, pickPart, PART_LABEL, PARTS, type Part } from "./parts";
import { snap } from "./More";

describe("the parts (U-51, owner D2)", () => {
  it("are four: This page, To do, Check and Changes, in that order", () => {
    expect(PARTS).toEqual(["page", "do", "check", "changes"]);
    expect(PARTS.map((p) => PART_LABEL[p].long)).toEqual(["This page", "To do", "Check", "Changes"]);
  });
});

describe("defaultPart", () => {
  const none = { claims: 0, article: false, actions: 0, formOrLetter: false };
  it("opens on Check when claims were found on an article", () => {
    expect(defaultPart({ ...none, article: true, claims: 6 })).toBe("check");
  });
  it("opens on To do on a form or a letter with things to do", () => {
    expect(defaultPart({ ...none, formOrLetter: true, actions: 4 })).toBe("do");
    expect(defaultPart({ ...none, formOrLetter: true, actions: 0 })).toBe("page");
  });
  it("opens on This page otherwise, also when a non-article has claims or a product page has things to do", () => {
    expect(defaultPart(none)).toBe("page");
    expect(defaultPart({ ...none, claims: 3 })).toBe("page");
    expect(defaultPart({ ...none, actions: 2 })).toBe("page");
  });
});

describe("pickPart", () => {
  const all: Part[] = [...PARTS];
  it("opens on the page's best part when it has something (U-04: no per-site memory)", () => {
    expect(pickPart(all, "check")).toBe("check");
    expect(pickPart(all, "do")).toBe("do");
  });
  it("falls back to the first part with something when the default is empty", () => {
    expect(pickPart(["check", "changes"], "page")).toBe("check");
    expect(pickPart([], "page")).toBe("changes");
  });
  it("keeps no choice on the device: the storage wrappers are gone", () => {
    expect(Object.keys(parts).filter((k) => /Choice|PARTS_KEY/.test(k))).toEqual([]);
  });
});

describe("nextTab", () => {
  const filled: Part[] = ["page", "check", "changes"];
  it("moves with the arrows and wraps", () => {
    expect(nextTab(filled, "page", "ArrowRight")).toBe("check");
    expect(nextTab(filled, "changes", "ArrowRight")).toBe("page");
    expect(nextTab(filled, "page", "ArrowLeft")).toBe("changes");
  });
  it("goes to the ends with Home and End, skipping parts with nothing in them", () => {
    expect(nextTab(filled, "check", "Home")).toBe("page");
    expect(nextTab(filled, "check", "End")).toBe("changes");
  });
  it("ignores other keys", () => {
    expect(nextTab(filled, "check", "a")).toBeNull();
    expect(nextTab(filled, "check", "Enter")).toBeNull();
  });
});
