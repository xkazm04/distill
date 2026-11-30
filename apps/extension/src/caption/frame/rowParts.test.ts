// UI wave D: the row's one contextual action (U-50, owner D1) and the Original key (U-67).
import { describe, expect, it } from "vitest";
import { contextual, isOriginalKey } from "./rowParts";

describe("contextual (U-50)", () => {
  const none = { failedRetry: false, form: false, foreign: false, translationShown: false };
  it("offers Try again first, after a failed run that trying again can help", () => {
    expect(contextual({ ...none, failedRetry: true, form: true, foreign: true, translationShown: true })).toBe("retry");
  });
  it("offers Guide me in English on a form in another language, also once it is translated (owner D1)", () => {
    expect(contextual({ ...none, form: true, foreign: true })).toBe("guide");
    expect(contextual({ ...none, form: true, foreign: true, translationShown: true })).toBe("guide");
  });
  it("offers Keep <language> on a translated page that is not a form", () => {
    expect(contextual({ ...none, foreign: true, translationShown: true })).toBe("keep");
  });
  it("offers the next empty field on a form in the reader's language, else the video's Skip", () => {
    expect(contextual({ ...none, form: true })).toBe("form");
    expect(contextual(none)).toBe("video");
  });
});

describe("isOriginalKey (U-67)", () => {
  const key = (k: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean }> = {}) => ({ key: k, ctrlKey: false, metaKey: false, altKey: false, ...mods });
  it("is O, either case, from a button of the strip", () => {
    expect(isOriginalKey(key("o"), { tagName: "BUTTON" })).toBe(true);
    expect(isOriginalKey(key("O"), { tagName: "BODY" })).toBe(true);
  });
  it("is not O while typing in a box, nor with a modifier, nor another key", () => {
    expect(isOriginalKey(key("o"), { tagName: "INPUT" })).toBe(false);
    expect(isOriginalKey(key("o"), { tagName: "TEXTAREA" })).toBe(false);
    expect(isOriginalKey(key("o", { ctrlKey: true }), { tagName: "BUTTON" })).toBe(false);
    expect(isOriginalKey(key("p"), { tagName: "BUTTON" })).toBe(false);
  });
});
