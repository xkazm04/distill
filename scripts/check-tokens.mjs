// Fails when the web app or the caption strip (apps/extension/src/caption/frame) holds a raw colour literal (hex, rgb(), hsl() and the other colour functions) outside the
// theme binding files. Colours go through names: a theme role (apps/web/src/ui/theme/roles.ts, bound by
// ui/theme/brand.ts) or a shell token (apps/web/src/brand/shell.ts). Runs in `npm run check`.
// It also fails on a font-size or border-radius number in a scoped stylesheet (see "Shape" below): type sizes and
// corner radii are design-system tokens (apps/web/src/ui/styles.css :root).
//
// Allowed, and printed on every run so they stay countable:
//   - THEME_FILES: the files that BIND values. A literal there is the authority, not a violation.
//   - an inline `token-literal-ok: <reason>` comment on the same line (loud, per line, never per file);
//   - KNOWN: a ratchet of literals that predate this gate, each with its reason. A KNOWN entry that no longer matches
//     fails the gate, so the list only shrinks.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = "apps/web/src";
// r5-04: the caption strip (the extension's frame) holds itself to the same rule: theme roles only.
const STRIP = "apps/extension/src/caption/frame";
const THEME_FILES = ["apps/web/src/ui/theme/brand.ts", "apps/web/src/ui/theme/derive.ts", "apps/web/src/brand/shell.ts"];
const KNOWN = [
  {
    file: "apps/web/src/ui/dom.ts",
    literal: "#0b5fff",
    reason: "HIGHLIGHT_FALLBACK, the outline inside the page iframe when no accent can be read. Owned by the shared UI; move it into ui/theme.",
  },
];
const SCANNED = /\.(ts|tsx|css|js|mjs|html)$/;
const TEST = /\.test\.(ts|tsx|js|mjs)$/;

const HEX = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![0-9a-zA-Z_-])/g;
const FUNC = /(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/g;
const SUPPRESS = /token-literal-ok:\s*\S/;

/** Every colour literal on one line. */
export function literals(line) {
  return [...line.matchAll(HEX), ...line.matchAll(FUNC)].map((m) => m[0]);
}

// The gate proves it is armed before it trusts a clean run.
const MUST_CATCH = ["color: #fff;", "fill: '#FF62AD'", "x = \"#5a347080\"", "rgb(0 0 0)", "rgba(0,0,0,.2)", "hsl(1 2% 3%)", "oklch(70% .1 200)"];
const MUST_PASS = ["href=\"#/demo/form/wayfill\"", "document.getElementById(\"root\")", "url(#n)", "%23n", "color-mix(in srgb, var(--fg) 8%, transparent)", "accentColor()", "#root { }", "label(x)"];
for (const s of MUST_CATCH) if (!literals(s).length) { console.error(`check-tokens: self-test missed a literal in ${s}`); process.exit(1); }
for (const s of MUST_PASS) if (literals(s).length) { console.error(`check-tokens: self-test flagged ${s}`); process.exit(1); }

for (const f of THEME_FILES) if (!existsSync(f)) { console.error(`check-tokens: theme file ${f} is gone - update THEME_FILES`); process.exit(1); }

const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const files = [...walk(ROOT), ...walk(STRIP)].map((f) => relative(".", f).replaceAll("\\", "/")).filter((f) => SCANNED.test(f) && !TEST.test(f));
if (!files.some((f) => f.endsWith("brand/brand.css"))) { console.error("check-tokens: brand.css was not scanned - the gate cannot see its target"); process.exit(1); }
if (!files.some((f) => f.endsWith("frame/kit.css"))) { console.error("check-tokens: the strip's kit.css was not scanned - the gate cannot see the strip"); process.exit(1); }

let bad = 0;
const suppressed = [];
const knownSeen = new Set();
for (const f of files) {
  if (THEME_FILES.includes(f)) continue;
  readFileSync(f, "utf8").split(/\r?\n/).forEach((line, i) => {
    for (const lit of literals(line)) {
      const known = KNOWN.findIndex((k) => k.file === f && k.literal === lit);
      if (known >= 0) { knownSeen.add(known); continue; }
      if (SUPPRESS.test(line)) { suppressed.push(`${f}:${i + 1} ${lit}`); continue; }
      console.error(`${f}:${i + 1}: raw colour ${lit} - use a theme role var(--fg|--accent|...) or a shell token var(--ink-*) from brand/shell.ts`);
      bad++;
    }
  });
}
KNOWN.forEach((k, i) => {
  if (!knownSeen.has(i)) { console.error(`check-tokens: KNOWN ${k.literal} is no longer in ${k.file} - delete the entry`); bad++; }
});

// ---- Shape: type sizes and corner radii (U-20, U-22) -------------------------------------------------------------
// In a scoped stylesheet a font-size or a border-radius is a design-system token, never a number. The tokens are
// declared once, as custom properties (the token blocks: e.g. `--text-md: .9375rem` in the :root of
// apps/web/src/ui/styles.css); declaring a custom property is never a finding, using a number for the property is.
//   font-size      var(<text token>) | inherit | 100% (the root)
//   border-radius  every part var(<radius token>) | 0 | N% | inherit (50% for dots, the drip's drop)
//   font           (the shorthand) holds no size: write `font: inherit` and set font-size from a token
// Each surface is its own scope with its own files and token names, so a surface with its own kit adds a block below.
const SHAPE_SCOPES = [
  {
    name: "web",
    files: files.filter((f) => f.startsWith(`${ROOT}/`) && f.endsWith(".css")),
    text: /^var\(--text-[\w-]+\)$/,
    radius: /^var\(--radius(?:-[\w-]+)?\)$/,
    must: ["apps/web/src/ui/styles.css", "apps/web/src/brand/brand.css"],
  },
  // ---- extension scopes: owned by the extension build (caption strip kit, side panel). Add a block here, e.g.
  // { name: "extension", files: files.filter(...), text: /^var\(--(?:text|k-fs)-[\w-]+\)$/, radius: /^var\(--(?:radius|k-r)[\w-]*\)$/, must: [...] },
];

const DECL = /(?<![\w-])(font-size|font|border(?:-(?:top|bottom)-(?:left|right)|-(?:start|end)-(?:start|end))?-radius)\s*:\s*([^;{}]+)/g;
const LENGTH = /\d(?:\.\d+)?(?:px|rem|em|ex|ch|pt|%|vw|vh)\b|\d\s*\/\s*[\d.]/;

/** The shape findings in one stylesheet's text: [{ line, prop, value }]. Comments are blanked (lines kept). */
export function shapeFindings(text, scope) {
  const src = text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
  const out = [];
  for (const m of src.matchAll(DECL)) {
    const prop = m[1];
    const value = m[2].replace(/!important/, "").trim();
    let ok;
    if (prop === "font-size") ok = value === "inherit" || value === "100%" || scope.text.test(value);
    else if (prop === "font") ok = !LENGTH.test(value.replace(/var\([^)]*\)/g, ""));
    else ok = value === "inherit" || value.split(/\s+(?![^(]*\))/).every((p) => p === "0" || /^\d+(?:\.\d+)?%$/.test(p) || scope.radius.test(p));
    if (!ok) out.push({ line: src.slice(0, m.index).split("\n").length, prop, value });
  }
  return out;
}

// The shape gate proves it is armed too.
const WEB = SHAPE_SCOPES[0];
const SHAPE_CATCH = [".a { font-size: .9rem; }", ".a { font-size: 14px }", ".a { border-radius: .6rem; }", ".a { border-radius: 0 4px 4px 0; }",
  ".a { font: 600 .72rem/1.15rem var(--font-body); }", ".a { border-top-left-radius: 3px; }", ".a { font-size: var(--k-fs-2); }"];
const SHAPE_PASS = [".a { font-size: var(--text-sm); }", ".a { border-radius: var(--radius-md); }", ".a { border-radius: 0 var(--radius-sm) var(--radius-sm) 0; }",
  ".a { border-radius: 50%; }", ".a { font: inherit; }", ":root { --text-md: .9375rem; --radius-sm: 6px; --font-body: x; }", "html { font-size: 100%; }",
  ".a { border-radius: var(--radius); }", "/* font-size: 12px */"];
for (const s of SHAPE_CATCH) if (!shapeFindings(s, WEB).length) { console.error(`check-tokens: shape self-test missed ${s}`); process.exit(1); }
for (const s of SHAPE_PASS) if (shapeFindings(s, WEB).length) { console.error(`check-tokens: shape self-test flagged ${s}`); process.exit(1); }

let shapeFiles = 0;
for (const scope of SHAPE_SCOPES) {
  for (const f of scope.must) if (!scope.files.includes(f)) { console.error(`check-tokens: ${scope.name} shape scope did not scan ${f}`); bad++; }
  for (const f of scope.files) {
    shapeFiles++;
    for (const x of shapeFindings(readFileSync(f, "utf8"), scope)) {
      console.error(`${f}:${x.line}: ${x.prop}: ${x.value} - use a design-system token (var(--text-*) / var(--radius*), ${scope.name} scope)`);
      bad++;
    }
  }
}
// ==== BEGIN extension block: the strip's scale (Wave B, U-20..U-22) ====
// In the strip's CSS (apps/extension/src/caption/frame/*.css) and the proof page, a font size, a corner or a gap comes
// from the kit's scale on kit.css :root (--k-fs-*, --k-radius*, --k-sp-*), the same px numbers as the web tokens: a px
// literal there fails. 0 and percentages stay allowed (a square corner, a round knob). Same `token-literal-ok:` escape.
const EXT_SCALE_FILES = [...walk(STRIP), "apps/extension/src/proof/proof.css"]
  .map((f) => relative(".", f).replaceAll("\\", "/")).filter((f) => f.endsWith(".css"));
const EXT_PX = /(?<![\w-])(font-size|border(?:-[a-z]+)*-radius|(?:row-|column-)?gap)\s*:[^;}]*?(?<![\w.-])\d*\.?\d+px/g;
/** Every scale literal on one line of the strip's CSS (the property it was found on). */
export function scaleLiterals(line) {
  return [...line.matchAll(EXT_PX)].map((m) => m[1]);
}
const EXT_MUST_CATCH = ["font-size: 13px;", "border-radius: 9px;", "gap: 6px;", "gap: var(--k-sp-1) 14px;", "row-gap: 2px", "border-top-left-radius: 3px", ".a { font-size: 11px }"];
const EXT_MUST_PASS = ["font-size: var(--k-fs-xs);", "border-radius: 50%;", "border-radius: 0;", "gap: var(--k-sp-3);", "--k-fs-xs: 13px; --k-radius: 10px;", "min-height: 32px;", "padding: 4px 12px;", "row-gap: 0;"];
for (const s of EXT_MUST_CATCH) if (!scaleLiterals(s).length) { console.error(`check-tokens: extension self-test missed a scale literal in ${s}`); process.exit(1); }
for (const s of EXT_MUST_PASS) if (scaleLiterals(s).length) { console.error(`check-tokens: extension self-test flagged ${s}`); process.exit(1); }
if (!EXT_SCALE_FILES.some((f) => f.endsWith("frame/caption.css"))) { console.error("check-tokens: the strip's caption.css was not scanned for scale literals"); process.exit(1); }
let extScaleSuppressed = 0;
for (const f of EXT_SCALE_FILES) {
  readFileSync(f, "utf8").split(/\r?\n/).forEach((line, i) => {
    for (const prop of scaleLiterals(line)) {
      if (SUPPRESS.test(line)) { extScaleSuppressed++; suppressed.push(`${f}:${i + 1} ${prop}`); continue; }
      console.error(`${f}:${i + 1}: px ${prop} - use the kit's scale var(--k-fs-*|--k-radius*|--k-sp-*) from caption/frame/kit.css`);
      bad++;
    }
  });
}
console.log(`check-tokens: extension scale checked (${EXT_SCALE_FILES.length} CSS files, ${extScaleSuppressed} suppressed)`);

// The side panel's own stylesheet sits on the web app's styles.css, so it takes the web tokens (--text-*, --radius*,
// --space-*): no colour literal, no font-size or corner number, and no px or rem gap of its own.
const PANEL_CSS = ["apps/extension/src/sidepanel/panel.css"];
const PANEL_SCOPE = { name: "side panel", text: /^var\(--text-[\w-]+\)$/, radius: /^var\(--radius(?:-[\w-]+)?\)$/ };
const PANEL_GAP = /(?<![\w-])((?:row-|column-)?gap)\s*:[^;}]*?(?<![\w.-])\d*\.?\d+(?:px|rem|em)/g;
for (const f of PANEL_CSS) {
  if (!existsSync(f)) { console.error(`check-tokens: ${f} is gone - update PANEL_CSS`); bad++; continue; }
  const text = readFileSync(f, "utf8");
  for (const x of shapeFindings(text, PANEL_SCOPE)) {
    console.error(`${f}:${x.line}: ${x.prop}: ${x.value} - use a web design-system token (var(--text-*) / var(--radius*))`);
    bad++;
  }
  text.split(/\r?\n/).forEach((line, i) => {
    if (SUPPRESS.test(line)) return;
    for (const lit of literals(line)) { console.error(`${f}:${i + 1}: raw colour ${lit} - use a theme role`); bad++; }
    for (const m of line.matchAll(PANEL_GAP)) { console.error(`${f}:${i + 1}: ${m[1]} literal - use var(--space-*)`); bad++; }
  });
}
console.log(`check-tokens: side panel checked (${PANEL_CSS.length} CSS file)`);
// ==== END extension block ====

if (bad) { console.error(`check-tokens: ${bad} finding(s)`); process.exit(1); }
console.log(`check-tokens: clean (${files.length} files; ${THEME_FILES.length} theme files hold the literals; ` +
  `${KNOWN.length} known, ${suppressed.length} suppressed; type sizes and radii are tokens in ${shapeFiles} stylesheets)`);
for (const k of KNOWN) console.log(`  known: ${k.file} ${k.literal} - ${k.reason}`);
for (const s of suppressed) console.log(`  suppressed: ${s}`);
