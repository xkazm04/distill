// Fails when the web app or the caption strip (apps/extension/src/caption/frame) holds a raw colour literal (hex, rgb(), hsl() and the other colour functions) outside the
// theme binding files. Colours go through names: a theme role (apps/web/src/ui/theme/roles.ts, bound by
// ui/theme/brand.ts) or a shell token (apps/web/src/brand/shell.ts). Runs in `npm run check`.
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
// ==== END extension block ====

if (bad) { console.error(`check-tokens: ${bad} finding(s)`); process.exit(1); }
console.log(`check-tokens: clean (${files.length} files; ${THEME_FILES.length} theme files hold the literals; ` +
  `${KNOWN.length} known, ${suppressed.length} suppressed)`);
for (const k of KNOWN) console.log(`  known: ${k.file} ${k.literal} - ${k.reason}`);
for (const s of suppressed) console.log(`  suppressed: ${s}`);
