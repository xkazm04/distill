// "Look": the side panel uses the Distill style, or matches the page the person is on (its colours, fonts and corners).
// U-12: the Distill style is the default, so the panel looks like the strip beside it and does not change face on
// every site; "Match this page" is the person's opt-in. Matching never costs readability: deriveTheme holds every
// contrast floor, a person whose system asks for more contrast always gets the Distill style, and one whose system
// asks for dark mode never gets a light page's colours.
import { useEffect, useMemo, useState } from "react";
import { BRAND_DARK, BRAND_LIGHT } from "@distill/web/ui/theme/brand";
import { deriveTheme, isDarkColor, pickFallback, readableColor } from "@distill/web/ui/theme/derive";
import type { PageThemeSeed, ThemeBinding } from "@distill/web/ui/theme/roles";
import { applyBinding } from "./applyBinding";

export type Look = "page" | "distill";
export const LOOK_KEY = "look";
/** U-12: what the panel looks like until the person chooses. */
export const DEFAULT_LOOK: Look = "distill";
/** The stored choice, or the default for anything else (nothing stored, an old or broken value). */
export const parseLook = (v: unknown): Look => (v === "page" || v === "distill" ? v : DEFAULT_LOOK);

export type LookStatus =
  | { kind: "page"; adjusted: boolean }
  | { kind: "distill"; why: "chosen" | "contrast" | "dark" | "unreadable" | "no-page" | "waiting" };

export interface ThemeChoice { binding: ThemeBinding; dark: boolean; status: LookStatus }

/** What the panel should look like. Pure, so every branch is tested without a browser. */
export function chooseTheme(o: {
  look: Look;
  moreContrast: boolean;
  prefersDark: boolean;
  /** The page's seed; null when it could not be read, undefined while it is being read. */
  seed: PageThemeSeed | null | undefined;
  hasPage: boolean;
}): ThemeChoice {
  const brand = (why: Extract<LookStatus, { kind: "distill" }>["why"]): ThemeChoice => ({
    binding: o.prefersDark ? BRAND_DARK : BRAND_LIGHT, dark: o.prefersDark, status: { kind: "distill", why },
  });
  if (o.moreContrast) return brand("contrast");
  if (o.look === "distill") return brand("chosen");
  if (!o.hasPage) return brand("no-page");
  if (o.seed === undefined) return brand("waiting");
  if (o.seed === null) return brand("unreadable");
  const t = deriveTheme(o.seed, pickFallback(o.seed, BRAND_LIGHT, BRAND_DARK));
  const bg = readableColor(t.binding["--bg"]);
  const dark = bg ? isDarkColor(bg) : o.prefersDark;
  // U-12: dark mode is honoured: a light page's colours would put a bright panel beside a dark system.
  if (o.prefersDark && !dark) return brand("dark");
  return { binding: t.binding, dark, status: { kind: "page", adjusted: t.adjusted.length > 0 } };
}

export function lookNote(s: LookStatus): string {
  if (s.kind === "page") return s.adjusted ? "Matched to this page. Some colours were adjusted for readability." : "Matched to this page.";
  switch (s.why) {
    case "contrast": return "Using the Distill style, because your computer asks for more contrast.";
    case "dark": return "Using the Distill style in dark, because your computer is in dark mode and this page is light.";
    case "unreadable": return "This page's colours could not be read, so Distill uses its own style.";
    case "waiting": return "Reading this page's colours...";
    default: return "";
  }
}

function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const onChange = () => setOn(m.matches);
    m.addEventListener("change", onChange);
    return () => m.removeEventListener("change", onChange);
  }, [query]);
  return on;
}

export interface ThemeSource { getTheme(): Promise<PageThemeSeed> }

/** Reads the setting and the page's seed, applies the chosen binding to the panel, and reports what it did. */
export function useLook(source: ThemeSource | null, refreshKey: number) {
  const [look, setLookState] = useState<Look>(DEFAULT_LOOK);
  const [seed, setSeed] = useState<PageThemeSeed | null | undefined>(undefined);
  const moreContrast = useMedia("(prefers-contrast: more)");
  const prefersDark = useMedia("(prefers-color-scheme: dark)");

  useEffect(() => {
    chrome.storage.local.get(LOOK_KEY).then(
      (r) => setLookState(parseLook(r[LOOK_KEY])),
      () => undefined,
    );
  }, []);

  const wantsPage = look === "page" && !moreContrast && source !== null;
  useEffect(() => {
    if (!wantsPage || !source) return;
    let live = true;
    // Keep the current look until the new page answers, so switching tabs does not flash.
    source.getTheme().then((s) => live && setSeed(s), () => live && setSeed(null));
    return () => { live = false; };
  }, [source, refreshKey, wantsPage]);

  const hasPage = source !== null;
  const choice = useMemo(
    () => chooseTheme({ look, moreContrast, prefersDark, seed, hasPage }),
    [look, moreContrast, prefersDark, seed, hasPage],
  );
  useEffect(() => {
    const root = document.documentElement;
    applyBinding(root, choice.binding);
    root.style.colorScheme = choice.dark ? "dark" : "light";
  }, [choice.binding, choice.dark]);

  const setLook = (l: Look) => {
    setLookState(l);
    void chrome.storage.local.set({ [LOOK_KEY]: l }).catch(() => undefined);
  };
  return { look, setLook, status: choice.status };
}

export function LookSetting({ look, onLook, status }: { look: Look; onLook: (l: Look) => void; status: LookStatus }) {
  const note = lookNote(status);
  return (
    <footer className="look" data-testid="look">
      <label>
        Look:
        <select value={look} onChange={(e) => onLook(e.target.value === "distill" ? "distill" : "page")}>
          <option value="distill">Distill style</option>
          <option value="page">Match this page</option>
        </select>
      </label>
      {note && <p className="look-note" role="status" data-testid="look-note">{note}</p>}
    </footer>
  );
}
