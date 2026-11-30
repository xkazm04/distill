# UI/UX polish backlog (2026-11-29)

One shared backlog from four blind, read-only scans: web × Opus 5.5 (WO), web × Fable 5.2 (WF), extension × Opus 5.5 (EO), extension × Fable 5.2 (EF).
Every scanner ran the real UI. They covered 1280×900 and 390×844, light and dark, and keyboard-only flows. Together they took about 700 screenshots, which live in the session scratchpad and are not in the repo.

- The full reports, each with its evidence and an exact fix, are in [`ui-scan/`](ui-scan/).
- Each item below cites the report IDs it merges. A builder reads those IDs for the detailed fix.
- ★ = both models found it independently.
- Columns: Imp = impact (H/M/L), Eff = effort (S/M/L), Demo = visible in the demo recording.

## Status: built 2026-11-29/30 (waves A-D merged to master)

All 60 items built through 8 builders in 4 waves. Gates on merged master: `npm run check` green; full extension e2e 176 passed, 16 skipped, 1 failed (the pre-existing `caption-translate.spec.ts:28`, see backlog.md).
The partial items were finished on 2026-11-30:
- U-35: one name per view (Read / Fill / Layout), in the web app and the extension.
- U-45: the loading line names where the work runs, but only once that is certain.
- U-46: short pasted text offers "What do I have to do?", which opens Layout.
- U-47: every summary is at least 2rem tall and the checklist boxes are 1.25rem.
- More gets min(60vh, 480px) of body: with More open, the strip may take 60% of the window, and it re-clamps when the window resizes.
- The phone tour line reads "2 of 7 · Main point", and the counter never cuts.
- U-66: Product names the facts the page already shows in one line, with "Show me the price".
- U-67: a screen reader hears one composed status line (`cap-spoken`). The visible copy is unchanged.
Still open: the device-first loading line says "on this device" while the model tries there, even if the SDK then falls back to the cloud. The result chip stays the authority.

Flaky under load: `handrail.test` and `caption-marks.spec.ts:174`, each passes alone. `printOnly.test` now waits for its steps to load and is no longer flaky.

## Root causes (what all four reports agree on)

1. **Everything is on screen at once.**
   - Web: Wayfill step 1 shows 330 words and 19 buttons. A 14–17-control sidebar never changes.
   - Extension: More shows about 545 words, 43 controls and 16 headings across 5 tabs. Empty sections render anyway.
2. **Trust is explained in sentences, again and again, instead of shown once.**
   - Home mentions privacy or the device 13 times.
   - Wayfill shows the same model note under every field.
   - The extension shows 35 per-section note lines and a 6-sample legend of the page marks.
3. **There is no design system.**
   - Web CSS has 36–42 font sizes, 28–32 radii, 60+ padding values and 25 ad-hoc `color-mix` tints.
   - There are two parallel button, chip and card sets (`.btn` vs `.workspace .btn`). The web app has 4 button shapes.
   - The extension strip, side panel, on-page notes and proof page each have their own component set.
   - In dark mode, the strip is a purple slab.
4. **The product is not the hero of the first 10 seconds.**
   - Home is 77% illustration, with the paste box at y≈845 of 900.
   - Showing the original beside the result is impossible below 1348 px.
   - The English guide for a form is 3 clicks deep in the extension.

## Owner decisions

**Resolved 2026-11-29: the owner took every recommendation (D1 yes, D2 4 tabs, D3 remove, D4 yes, D5 yes, D6 keep suggestions visible).**

| # | Decision | Options | Recommendation |
|---|---|---|---|
| D1 | A "Guide me in English" primary button on foreign-language forms (EF-4). It reverses the 2026-11-21 rule that the strip suggests no next step. | yes / no | **Yes.** It is offered, nothing starts by itself, and it is the strongest demo path. |
| D2 | More's tabs | 3: Page / Do / Settings (EO-1); 4: This page / To do / Check / Changes (EF-5) | **4.** Check is a demo moment and deserves its own tab. |
| D3 | The remembered More tab per site (★ EO-23, EF-9) | remove it; key it by path | **Remove it.** The page's best tab wins. |
| D4 | Page marks off by default and drawn only while their list is open (★ EO-4, EF-1). A setting keeps today's behaviour. | yes / no | **Yes.** It touches many specs and snapshots. |
| D5 | Original shown beside the result by default on every tab when there is room (WF-5) | yes / Wayfill only | **Yes.** It is the best proof of the product. |
| D6 | Check verdicts behind a "Details" disclosure (EF-15). Google's grounding terms expect Search Suggestions to show with the answer. | collapse all; keep suggestions visible | **Keep suggestions visible.** Collapse only the reason and extra sources. |

## Wave A: bugs and quick wins (all S, demo-visible; do first, before recording)

| ID | Item | Sources | Imp | Eff | Demo |
|---|---|---|---|---|---|
| U-01 | Size the model-card icon in its own component. Today it renders as a giant black glyph on the letter screen. Add a shared `.icon` class for every inline SVG. | ★ WO-11, WF-2 | H | S | yes |
| U-02 | "Link your Google account" button: fix its 1:1 contrast in the light sidebar with `.ws-side .btn` using the sidebar tokens. Add a contrast test. | WF-1 | H | S | yes |
| U-03 | Call and Write show browser link blue. Use `a.btn { color: inherit }` and a `.btn` colour, and add a contrast test. | ★ EO-16, EF-7 | H | S | yes |
| U-04 | Remove the per-site remembered More tab and always open on the page's best tab (subject to D3). | ★ EO-23, EF-9 | H | S | yes |
| U-05 | Add the missing sidebar icon for "A form with a ready guide". | ★ WO-12, WF-24 | M | S | yes |
| U-06 | Show tours only when they have 3 or more steps. Show the full step text, at most 2 lines, inside the 8% bar budget. | ★ EO-12, EF-24 | M | S | yes |
| U-07 | Hide the currency-rates error unless the page has a price, and fix the alert icon's wrap. | EO-13 | M | S | yes |
| U-08 | When the AI is busy, say why basic steps were used and offer "Try again" (re-run pathWizard). Basic step titles become the cleaned label, not `Fill in: "…"`. Show one error notice, not two stacked (Recast fallback). | ★ WO-18, WF-13, WF-14 | H | S | yes |
| U-09 | Moving focus into More when it opens, with Tab staying inside the strip. Remove the tab stop on the source chip. | EO-7 | H | S | kbd |
| U-10 | Keep the Explain offer and the link notes clear of the strip on a phone: clamp to `innerHeight - stripHeight`. | EO-8 | M | S | phone |
| U-11 | Web `#/demo/<id>/handrail` with no bridge shows a blank panel. Fall back to Read. | WF-12 | M | S | maybe |
| U-12 | Open the side panel in the Distill look by default. "Match this page" becomes opt-in, and dark mode is honoured. | ★ EO-19, EF-18 | H | S | yes |
| U-13 | Collapse the guide notice to one line: name · reviewer/date or draft · Official instructions. Details go in a disclosure that opens itself only for drafts or changed fields. | ★ WO-9, WF-23 | H | S | yes |
| U-14 | Show the Wayfill model note once per step, below the fields, with an inline Download button. | ★ WO-8, WF-6(3) | M | S | yes |

## Wave B: one design system (foundation for everything after it)

Grounded in `ui/theme/roles.ts` and `brand.ts`, `brand/shell.ts`, the motion tokens at `styles.css:11-28` (they are already right; copy their pattern) and the extension `kit.css:184-193` scale.
The side panel loads the web `styles.css`, so the web and extension scales must use the same numbers. Extend `scripts/check-tokens.mjs` so it also bans font-size and radius literals outside the token blocks.

| Token group | Target |
|---|---|
| Type | Root 16 px everywhere: drop the 112.5% root on Home and Letter. `--text-xs` 13 px (captions, tags, kbd; the floor), `--text-sm` 14, `--text-md` 15 (UI body), `--text-lg` 17 (reading), `--text-xl` 20, `--text-2xl` 24, `--text-3xl` 32, `--text-display` clamp(2rem,3.6vw,3rem) for the Home tagline only. Weights 400 and 600, plus 700 for the display font and source chips. The extension `--k-fs-*` map to the same px. |
| Spacing | 4 px base: `--space-1` .25rem, 2 .5, 3 .75, 4 1, 6 1.5, 8 2, 12 3. One page gutter for the header, toolbar and content. The extension keeps `--k-sp-1..6` and adds 7 = 32 px. |
| Radius | `--radius-sm` 6 px (tags, kbd), `--radius-md` 10 px (buttons, inputs, segmented controls, notices), `--radius` 14 px (cards), `--radius-pill` (chips). Retire every other value. |
| Surfaces | `--hairline`, `--line-strong`, `--surface-hover`, `--surface-active`, `--skeleton`, `--scrim`, all derived from roles. Anything pressable or typed into has a full-strength `--line` border (≥3:1). |
| Colour meaning | Accent = actions. Pink = focus only. The chip inks (device, cloud, agent) appear only on source chips. Warn = problems. `--note-bg` moves to a neutral tint in light mode. The dark `--card` gets more lift. |

| ID | Item | Sources | Imp | Eff | Demo |
|---|---|---|---|---|---|
| U-20 | Type scale tokens; replace every literal (web + extension). | ★ WO-14, WF-7, EO-15 | H | M | yes |
| U-21 | Spacing scale tokens; fix the visible misalignments (paste card, sidebar insets, gutters). | WF-21, EO-15 | M | M | yes |
| U-22 | Radius, border and surface tokens replacing the 25 `color-mix` literals; control boundaries at 3:1. | WF-20, EF-21 | M | M | yes |
| U-23 | One button set: `.btn` (secondary), `.btn-primary`, `.btn-quiet`; sizes sm 32 / default 36 / lg 44. Delete the `.workspace` overrides, the Back/Home pills and the `.link` text buttons. Buttons are never underlined. Use one primary per view. | ★ WF-8, WO-25, EO-16, EF-3 | H | M | yes |
| U-24 | Chips: an outline means "press me", a tint means "status". The source chip keeps its shape marks (law) and becomes a button that shows its reason on tap or keyboard. The reason names the cause, e.g. "Ran in the cloud: the model on this device is not downloaded yet". | ★ WF-25, WO-16, EF-3, EF-8 | M | M | yes |
| U-25 | Give each brand colour one meaning: stepper done state in `--fg`, not chip green; neutral `--note-bg`; pale butter warn with a left rule. | ★ WO-15, WF-22 | M | S | yes |
| U-26 | One design language: keep the riso offset shadow for brand moments only (the Home hero and one primary card). Workspace, Letter and the panel use the flat card recipe. | WO-13 | H | M | yes |
| U-27 | Dark mode: separate the sidebar < page < card levels; calm the hero (brightness/saturation, or a night print); the strip gets a neutral dark surface with aubergine as accent only; the strip follows the page's lightness. | WO-22, WF-29, EO-18, EF-28 | M | S | dark |

## Wave C: web surfaces

| ID | Item | Sources | Imp | Eff | Demo |
|---|---|---|---|---|---|
| U-30 | Home hero in 2 columns at ≥901 px. Left: wordmark, tagline, lead and start card. Right: illustration at `max-height: min(52vh,460px)`. The textarea, "Make it clear" and the first example sit inside 900 px; on a phone the start card is above the illustration. | ★ WO-1, WF-3 | H | M | yes |
| U-31 | One start card. Textarea with a primary "Make it clear", then two secondary buttons, "Open a PDF form" and "Photo of a letter", with one shared privacy caption. Keep every test id. Examples: "Try an example", with verbs ("Fill it in →"). | ★ WO-2, WF-4 | H | M | yes |
| U-32 | Tell the privacy story once per screen. "How it works" becomes 3 lines of ≤12 words. Drop the footer paragraph. Remove the duplicated letter figcaption and Wayfill kept/forget lines. | ★ WO-3, WF-4 | H | S | yes |
| U-33 | Quiet sidebar. The model card becomes one status row ("On-device AI: not downloaded [Download]"), with Download a small secondary button, never the loudest. The legend, App Check line (hidden in debug mode) and provider choice go behind "Where results are made". Account, language, theme and reset go behind one Settings disclosure. Drop the kbd badges and the filler sub-lines. | ★ WO-4, WO-5, WF-9 | H | M | yes |
| U-34 | Original beside at 1280. `BESIDE_MIN_WIDTH` becomes 880, and the sidebar collapses to a 3.5rem icon rail while the original is beside (the model state stays as a labelled dot). Default to beside if D5 is approved. | ★ WO-6, WF-5 | H | M | yes |
| U-35 | One header row. Drop the `ws-blocks` "blocks" jargon and the duplicate counts; show the language as a name, hidden when it is the reader's. The Original control is labelled "Original page: Off / Beside / Only". On a phone, merge the breadcrumb into the top bar and make Original an icon button, so content starts at ≤180 px. Use one name per view (Read / Fill / Layout). | ★ WO-10, WO-21, WF-10 | H | M | yes |
| U-36 | Wayfill step card: question → field → Next. Remove the kicker and "N of M answered" when the stepper shows; the original label becomes a muted "On the form: Jméno" caption. Put English first in the toolbar title and labels (the Czech in a muted `lang` span). Align paired inputs. | ★ WF-6, WO-7 | H | M | yes |
| U-37 | Drop generic format hints and placeholders (text, string, any, example). Show format and example as one muted caption. | WO-17 | M | S | yes |
| U-38 | Finish screen as a verdict. Headings "Ready to send" / "1 answer still needed", 3 count chips, and problems first. Fine rows go behind "See all N answers", with one Edit per step group. | ★ WF-11, WO-18 | H | M | yes |
| U-39 | "What does this mean?" becomes a 24 px "?" icon at the end of the label row. The explanation renders under the field at full width; "Save to my form words" is a quiet button, and the never-your-answers line appears after saving. | WF-15 | M | S | yes |
| U-40 | Read on a page with a form: show a CTA row at the top, "This page has a form. [Fill it in step by step]", and stop flattening fieldsets into one list item. | WF-16 | M | S | yes |
| U-41 | New layout (Recast): the summary and key facts span full width with no grid holes; sources become one quiet "Sources (n)" link per card; Rebuild becomes an icon button; tone labels only on warnings; the dropped count stays on screen (law). | ★ WO-19, WF-17 | M | M | yes |
| U-42 | Letter result order: source chip, summary, then Deadline / Amount due as a 2-up display row, then What to do, then From/About as a quiet `dl`. Show the header wordmark on the letter screen. | ★ WO-23, WF-18 | M | S | yes |
| U-43 | Letter consent and download copy agree. The `chrome://flags` string moves behind "Read photos on this device instead". The explicit send-to-cloud button and the content warning stay (law). | ★ WO-24, WF-18 | L | S | yes |
| U-44 | A `<main>` landmark, a skip link, and roving tabindex on the views tablist and the stepper. The first field is reachable in ≤8 tabs. | ★ WO-20, WF-19 | M | S | no |
| U-45 | Loading, empty and dead-end states. One status line above the skeleton, naming where it runs once the router knows. Page-open happens inside the workspace shell. A missing example offers the 4 demo cards. | WF-27, WO-26 | L | S | yes |
| U-46 | Pasted text gets a name (its first 6 words), with no UND tag. Optional: a "What do I have to do?" button that opens New layout. | WF-26 | L | S/M | maybe |
| U-47 | Small targets: checkboxes 1.25rem, `summary` ≥2rem, footer links padded. | WF-28 | L | S | no |

## Wave D: extension surfaces

| ID | Item | Sources | Imp | Eff | Demo |
|---|---|---|---|---|---|
| U-50 | First line: mark, sentence, at most ONE fact chip (to-do > claims > date > removed; the rest fold into "+n more"), the source chip, at most ONE contextual action (Guide me in English on forms if D1 is approved, Keep Czech, or Try again), then More and Original. Plain moves into More as a switch. ≤5 tab stops. | ★ EO-5, EF-2 | H | M | yes |
| U-51 | More structure: 4 tabs (D2). The body has one fixed height, `min(45vh,360px)`, scrolling inside, and the tallest-so-far freeze is deleted. A slim More footer is the same on every tab: the model state (with Download), Open side panel and Close Distill, moved out of "What was removed". | ★ EO-1, EF-5, EO-9, EO-10, EF-8 | H | L | yes |
| U-52 | A section with nothing to show returns null, so its tab hides. Unavailable AI is said once, in the footer and the chip panel. Covers the undated byline, Ask with no AI, Claims with no AI and the empty Removed section. | ★ EO-1, EF-10 | H | S | yes |
| U-53 | Cut the notes and legends. A note survives only for something the person must act on or would be surprised by. The rest move to `title` or a placeholder. The marks legend goes behind "What the marks mean" and shows only marks present on the page (or is dropped under D4). | ★ EO-2, EO-3, EF-16 | H | S | yes |
| U-54 | Ask goes first in This page and is the primary button when the input has text. The answer sits in a `--note-bg` card with the chip and Show me, scrolls into view, and on a phone the sheet goes full. | ★ EO-24, EF-11 | H | S | yes |
| U-55 | Settings becomes one list of switch rows (switch · label · quiet state at the right), two columns from 720 px, with one "Kept on this device." footnote. Features that acted on this page sort first, and a failed row shows its reason in the state slot. | ★ EO-14, EF-6 | H | M | yes |
| U-56 | To do: deduplicate Actions against Contact, use one action order (primary, Show me, Copy) and fixed action columns. | ★ EO-11, EF-14 | M | S | yes |
| U-57 | Page marks only when asked (D4). Action highlights use an underline, not a yellow fill. Never gloss dates inside translated blocks or h1–h3. | ★ EO-4, EF-1 | H | M | yes |
| U-58 | One reading column: apply max-width to the main-text container, not block by block. | ★ EO-21, EF-17 | M | M | yes |
| U-59 | On-page notes (Explain, link notes) in the Distill look: brand colours by color scheme, 1 px line border, radius 10, 14 px, the source as a chip. System font, no network, `forced-colors` kept. | ★ EO-17, EF-25 | M | M | yes |
| U-60 | Phone strip in one 56 px row: mark, short sentence, chip, then More and Original as 44 px buttons; fact chips become "+3 more". The tour line becomes "2 of 7 · Main point". | ★ EF-12, EO-22 | H | M | phone |
| U-61 | Phone sheet chrome: grip plus a 44 px close icon; drop the "Full screen" text button; the strip row hides while the sheet is open, with Original in the sheet bar; open at 0.62–0.70. At least 55% of the sheet is content. | ★ EO-6, EF-13 | H | M | phone |
| U-62 | Side panel at 420 px: hide the duplicate title row, merge the counters into the step bar, collapse the guide provenance to one line, and make Back/Skip/Next a sticky foot. The first input sits at y ≤ 400. Shares U-36 and U-13. | ★ EF-19, EO-20 | H | M | yes |
| U-63 | Check: ask for consent once above the list. The verdict goes under its claim, and a Details disclosure holds the reason and other sources (D6). | EF-15 | M | M | if shown |
| U-64 | A failed run shows as a failure: "Not translated: the AI is busy", with the alert icon and Try again as the contextual action. | EF-20 | M | S | if it fails |
| U-65 | A chip opens its own section (scroll plus a 1.5 s wash), not only its tab. The tab row fades at the end when it scrolls. | EF-22, EF-23 | M | S | yes |
| U-66 | Product and Video: don't repeat facts visible on the page; use one line with "Show me the price". | EF-29 | L | M | shop demo |
| U-67 | Keyboard: an `O` key toggles Original while focus is in the strip. One status wording, built from the sentence and chips. | EF-26, EF-27 | L | S/M | no |
| U-68 | Side panel access view: a numbered one-page step first, with "Allow on all sites" as a secondary button (keep the exact grant wording). The drawer is top-aligned. | EF-30 | L | S | maybe |
| U-69 | Proof page (developer): no empty frame at rest; plain status and source chips; one-line summaries per fixture; tables scroll. | EO-25, EF-30 | L | S | no |

## Build notes

- **Laws hold in every item.** The source chip, the model state while it matters, the one-control Original, cloud consent, the reviewed/draft truth of guides and the dropped-and-counted door may become quieter, but never disappear.
- **Tests.**
  - Most items move test ids rather than delete them. Keep every `data-testid`.
  - Playwright `toBeVisible` checks need a `<details>` opened first.
  - The extension's 26 approved pictures (`e2e/caption-visual.spec.ts-snapshots`) will change in Waves B and D. Update them deliberately, one wave at a time, and look at each.
  - Specs that assert exact copy: Home.test, wayfillPage, wayfillAnswers, guides, caption-ask, caption-translate:55 (row button count), caption-parts:133 (remembered tab), caption.spec:69 (no next step; changes under D1).
- **Order.** Wave A is independent and safe before the recording. Wave B goes before C and D, because C and D restyle with its tokens. Within C and D, the scopes split cleanly by file: Home; workspace shell; Wayfill; Recast and Letter; strip and More; page side; side panel.
- **Scan caveats.**
  - The extension AI states used the e2e stand-in model, not real Gemini Nano.
  - A cloud 429 during the web scans means some flow shots show the busy path. That path is real and is covered by U-08.
  - Pixel offsets are read off screenshots and are approximate.
