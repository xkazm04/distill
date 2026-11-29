import { describe, expect, it } from "vitest";
import { BRAND_DARK, BRAND_LIGHT } from "@distill/web/ui/theme/brand";
import { ROLES } from "@distill/web/ui/theme/roles";
import { applyBinding } from "./applyBinding";
import { chooseTheme, DEFAULT_LOOK, lookNote, parseLook } from "./look";

const LIGHT_NEWS = { bg: "rgb(250, 250, 250)", fg: "rgb(26, 26, 26)", link: "rgb(196, 48, 43)", scheme: "light" as const };
const base = { look: "page" as const, moreContrast: false, prefersDark: false, seed: LIGHT_NEWS, hasPage: true };

describe("the default look (U-12)", () => {
  it("is the Distill style until the person chooses Match this page", () => {
    expect(DEFAULT_LOOK).toBe("distill");
    expect(parseLook(undefined)).toBe("distill");
    expect(parseLook("garish")).toBe("distill");
    expect(parseLook("page")).toBe("page");
    expect(parseLook("distill")).toBe("distill");
    expect(chooseTheme({ ...base, look: DEFAULT_LOOK }).status).toEqual({ kind: "distill", why: "chosen" });
  });
});

describe("chooseTheme", () => {
  it("matches the page when Match this page is chosen", () => {
    const c = chooseTheme(base);
    expect(c.status).toEqual({ kind: "page", adjusted: false });
    expect(c.binding["--bg"]).toBe("#fafafa");
    expect(c.dark).toBe(false);
    expect(lookNote(c.status)).toBe("Matched to this page.");
  });

  it("says when colours were adjusted", () => {
    const c = chooseTheme({ ...base, seed: { bg: "#ffffff", fg: "#eeeeee" } });
    expect(c.status).toEqual({ kind: "page", adjusted: true });
    expect(lookNote(c.status)).toBe("Matched to this page. Some colours were adjusted for readability.");
  });

  it("uses the Distill style when the system asks for more contrast, even if Match is chosen", () => {
    const c = chooseTheme({ ...base, moreContrast: true, prefersDark: true });
    expect(c.binding).toBe(BRAND_DARK);
    expect(c.status).toEqual({ kind: "distill", why: "contrast" });
  });

  it("uses the Distill style when the person chose it", () => {
    expect(chooseTheme({ ...base, look: "distill" }).binding).toBe(BRAND_LIGHT);
  });

  it("falls back to the Distill style when the page cannot be read", () => {
    const c = chooseTheme({ ...base, seed: null });
    expect(c.binding).toBe(BRAND_LIGHT);
    expect(lookNote(c.status)).toMatch(/could not be read/);
  });

  it("honours dark mode: a light page under a dark system gets the dark Distill style, and says why (U-12)", () => {
    const c = chooseTheme({ ...base, prefersDark: true });
    expect(c.binding).toBe(BRAND_DARK);
    expect(c.dark).toBe(true);
    expect(c.status).toEqual({ kind: "distill", why: "dark" });
    expect(lookNote(c.status)).toMatch(/dark mode/);
    // A dark page under a dark system is still matched.
    expect(chooseTheme({ ...base, prefersDark: true, seed: { bg: "rgb(13, 17, 23)", fg: "rgb(230, 237, 243)" } }).status.kind).toBe("page");
  });

  it("follows a dark page into the dark fallback", () => {
    const c = chooseTheme({ ...base, seed: { bg: "rgb(13, 17, 23)", fg: "rgb(230, 237, 243)" } });
    expect(c.dark).toBe(true);
  });
});

describe("applyBinding", () => {
  it("binds every role on the root element", () => {
    const root = document.createElement("div");
    applyBinding(root, BRAND_LIGHT);
    for (const role of ROLES) expect(root.style.getPropertyValue(role)).toBe(BRAND_LIGHT[role]);
  });
});
