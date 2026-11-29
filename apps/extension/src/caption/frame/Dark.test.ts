// U-27 (EF-28): the strip follows the page's lightness, not only the system's.
import { describe, expect, it } from "vitest";
import { autoDark, parseDarkPrefs, stripDark } from "./Dark";

describe("stripDark", () => {
  it("keeps the light strip on a light page in system dark mode", () => {
    expect(stripDark(true, false, false)).toBe(false);
  });
  it("goes dark on a dark page, or a light page with Dark page on, in system dark mode", () => {
    expect(stripDark(true, true, false)).toBe(true);
    expect(stripDark(true, false, true)).toBe(true);
  });
  it("lets the system decide while the page's lightness is not known yet", () => {
    expect(stripDark(true, undefined, false)).toBe(true);
    expect(stripDark(false, undefined, false)).toBe(false);
  });
  it("stays light in system light mode, whatever the page", () => {
    expect(stripDark(false, true, false)).toBe(false);
    expect(stripDark(false, false, true)).toBe(false);
  });
});

describe("Dark page prefs", () => {
  it("auto only when the person chose it and the system is dark", () => {
    expect(autoDark(parseDarkPrefs({ auto: true }), true)).toBe(true);
    expect(autoDark(parseDarkPrefs({ auto: true }), false)).toBe(false);
    expect(autoDark(parseDarkPrefs("x"), true)).toBe(false);
  });
});
