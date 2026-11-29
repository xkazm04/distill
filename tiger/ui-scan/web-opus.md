# Distill web app - UI/UX scan (WO, Opus)

Scope: apps/web (Home, workbench sidebar/header, Read, Fill a form, New layout, Read a letter, model card, settings).
Method: dev server on :5201 with the real .env (cloud answers real; headless Chromium has no built-in model, so the model
state is `downloadable` everywhere). Playwright at 1280x900 and 390x844, light and dark, plus a keyboard Tab walk and a
fill-to-finish flow. First-screen metrics were measured in the page (visible text words, visible controls, computed font
sizes). CSS counts come from `apps/web/src/ui/styles.css` (609 lines) and `apps/web/src/brand/brand.css` (260 lines).

## Verdict

1. **The task is never the hero.** Home at 1280x900 shows 0 actions and 20 words (a 696px illustration), with the paste box at y=843. In the workbench, chrome comes before content: a 17-control sidebar, 2-3 header rows, and the loudest button is "Download the model". On a phone, the first question starts at y=555.
2. **Trust is explained in words, again and again, instead of shown once.** Home mentions the device or privacy 13 times. Wayfill repeats the model note under every field and adds a 4-line guide notice. The sidebar keeps a 4-line legend. Screens reach 333-422 words and 18-19 buttons before the person types anything.
3. **There is no single design system, and the cracks show.** Home and Letter use riso offset shadows and pill buttons; the workbench is a flat dashboard. Root font size is 18px on one, 16px on the other. The CSS has 42 font-size values, 32 radii and 4 button shapes. Butter and pink each carry 3-4 meanings. Visible bugs remain: a giant black phone glyph on the letter screen and a missing nav icon.

## Findings

### WO-1 Put the action on Home's first screen: copy and start left, illustration right
- surface: web   area: Home hero   files: apps/web/src/Home.tsx:81-140, apps/web/src/brand/brand.css:84-109
- evidence: At 1280x900 the first screen holds 20 words, 0 buttons, 0 links and 0 inputs. `.hero-print` is 696px tall, and the paste card starts at y=843 with its button at y=1124. At 390x844 the "Make it clear" button is at y=862, below the fold. The page is 2585px tall on desktop (2.9 screens) and 3089px on phone (3.7). Screenshots: web-opus/home-desk-light.png, home-desk-light-full.png, home-phone-dark.png.
- fix: Make the hero a 2-column grid at >=901px: left column holds the tagline, a 1-line lead and the start card (WO-2); right column holds the illustration at `max-height: 26rem` (object-fit: cover, cropped to the still and the Read/Check/Done card). Keep the wordmark in the header (stop hiding `.shell-home` on Home, brand.css:34) instead of setting it into the image. On phone, put the illustration under the start card or cap it at 9rem. Target: tagline, start card and its primary button visible above 900px on desktop and above 844px on phone.
- impact: high   effort: M   demo-visible: yes
- risk/law: none (Home.test.tsx may query hero structure).

### WO-2 Merge the three "Or ..." entry cards into one start card with three choices
- surface: web   area: Home   files: apps/web/src/Home.tsx:100-140, brand.css:105-109
- evidence: Three separate cards (paste, "Or fill in a PDF form", "Or read a letter from a photo") each carry their own heading, privacy sentence and button. Then "Or try an example page" adds 4 more cards, and "How it works" 3 more: 10 cards and 7 CTAs on one page. The textarea label says "the text or HTML of a page" (jargon). Screenshot: home-desk-light-full.png.
- fix: Build one card with a segmented control `Paste text | PDF form | Photo of a letter` (reuse `.seg`). Each segment shows one input and one primary button ("Make it clear" / "Open a PDF" / "Choose a photo"). Write one privacy line under the card: "Read on your device first. What you type never leaves it." Label: "Paste a letter, a form or a page". Keep every test id (`open-pdf`, `open-letter`, `letter-card`) on the new elements.
- impact: high   effort: M   demo-visible: yes
- risk/law: none; keep the "photo never saved" and "PDF never uploaded" meaning in the per-segment helper text (one short line each).

### WO-3 Say the privacy story once per screen, not 13 times
- surface: web   area: Home, Wayfill, letter   files: Home.tsx:15-29,105-132,170-176; Wayfill.tsx:85,1129,1228-1238; LetterView.tsx:174,212
- evidence: The Home text matches device/never/stays 13 times (two entry cards, all 3 "How it works" steps, the footer twice). The footer repeats the URL notice: "This page cannot open other websites ...". On Wayfill's first screen, "kept on this device" appears 3 times (Remember checkbox, kept line, model note). The letter screen has a figcaption, a panel sentence and a consent paragraph.
- fix: Home: reduce "How it works" to 3 one-line steps of at most 12 words each (e.g. "Your device reads it first", "The cloud sees structure, never answers", "Your answers stay here"). Drop the footer's first paragraph and keep only the Privacy link plus the extension link. Wayfill: merge the "kept until you close the tab" line and "Forget my answers" into the Remember row's helper. Letter: drop the figcaption "Kept on this device only while this page is open" (the panel already says it).
- impact: high   effort: S   demo-visible: yes
- risk/law: Values law is untouched (copy only). Tests that assert exact strings (Home.test.tsx, wayfillPage.test.tsx) need updating.

### WO-4 Stop "Download the model" from being the loudest button in the workbench
- surface: web   area: Sidebar model card   files: apps/web/src/ui/chips.tsx:133-160, styles.css:265-283
- evidence: The model card takes 215px of the 900px sidebar: status (2 lines), a full-width `btn-primary` "Download the model", and a legend of 4 lines (On this device / In the cloud / "Verified with App Check (debug token)" / "Each result shows where it ran."). On the Wayfill first screen, Next is disabled, so this is the only filled primary button. In dark it is butter yellow, the brightest object on screen. Screenshots: form-wayfill-desk-dark.png, flow-phone-drawer-dark.png, guide-wayfill-desk-light-full.png.
- fix: Compact the card to one row: phone icon, "Device model: not downloaded", and a `btn-small` (outlined, not primary) "Download". Move the legend and App Check line behind a `<details>` "Where results come from" (closed by default). The source chips already carry shape plus colour, so the legend is reference material. Hide the App Check line when mode is `debug` (developer information).
- impact: high   effort: S   demo-visible: yes
- risk/law: "Say where it ran" requires the model state while it matters. Keep the state visible in one line (and on Wayfill when suggestions need it, WO-8). account.test/surfaces tests check `model-state` and `app-check` test ids; keep them inside the details.

### WO-5 Move rarely used settings out of the always-visible sidebar
- surface: web   area: Sidebar   files: apps/web/src/ui/Workspace.tsx:325-330,492-512; App.tsx:79-117
- evidence: The sidebar has 17 focusable controls and 91 words: 5 page links (4 of them demo pages), 3 views with a sub-line and a kbd hint each, the model card, account line plus "Link your Google account", "I read in", "Offer the new layout", "Reset settings", and the 3-way theme switch. At 1280x900 with the account button, the theme switch falls below the fold of the sticky 100vh sidebar (guide-wayfill-desk-light-full.png).
- fix: Sidebar = brand, Pages, Views, compact model row (WO-4), then one "Settings" button that opens a popover/sheet holding language, "Offer the new layout", account/link, theme and reset. Drop the per-view `kbd` badges (keep `aria-keyshortcuts` and mention keys 1-3 in the Settings sheet). Drop the redundant sub-lines "Made when you open it" and "A form is on this page" (keep counts once a result exists).
- impact: high   effort: M   demo-visible: yes
- risk/law: none; Settings/AccountLine tests (account.test.tsx, workbench.test.tsx) target test ids, not position.

### WO-6 Show the original form beside the guide at 1280px laptops
- surface: web   area: Workspace original control   files: apps/web/src/ui/Workspace.tsx:24,123-125
- evidence: `BESIDE_MIN_WIDTH = 1100` measures the main area. With the 248px sidebar, Beside appears only at viewport >= ~1350px. At 1280x900 the Original control offers only Hide/Full, so the signature effect (the Czech form filling itself as you answer) is invisible: the person types "Olena" and nothing visible changes. At 1600 it works and looks good. Screenshots: flow-wayfill-2-filled-1.png (1280: no original), flow-wayfill-5-beside-1600.png.
- fix: When `mode === "beside"`, collapse the sidebar to a 3.5rem icon rail (views as icons, Pages and Settings in the drawer), and lower `BESIDE_MIN_WIDTH` to 880. At 1280 that gives ~1220px main: original 45%, guide 55% (~670px, which the existing `@container view (max-width: 50rem)` already handles as a single-column step with a progress bar).
- impact: high   effort: M   demo-visible: yes
- risk/law: Supports "the original page is never lost". workbench.test.tsx asserts BESIDE_MIN_WIDTH behaviour, so update the constant and the test together.

### WO-7 Translate the Wayfill heading and put English first in field labels
- surface: web   area: Wayfill toolbar and step card   files: Wayfill.tsx:938,1055-1059, styles.css:375-376
- evidence: The toolbar h2 is `structure.title`, i.e. the Czech "Žádost o dětský příspěvek" / "Žádost o rezidentní parkovací kartu", on an English-reader screen. Each label is Czech ("Jméno (required) label on the form"), followed by a dangling 12.5px "label on the form" tag. In the guide demo the second label wraps to 3 lines, so the two inputs of one step sit 43px apart vertically (540 vs 583). Screenshots: guide-wayfill-desk-light-full.png, form-wayfill-desk-dark.png.
- fix: Toolbar: show the English name (guide `formName.en`, or the wizard's title in the reader language when present), with the Czech in a muted `lang`-tagged span after it. Label row: the English field name (step label / field translation when available) in bold, then on the same line a muted "on the form: Jméno". Replace the "label on the form" suffix. Make `.wf-fields.cols` use `align-items: end`, or move secondary text under the input, so paired inputs align.
- impact: high   effort: M   demo-visible: yes
- risk/law: Form labels are structure, never values; no law touched. wayfillPage/guides tests assert `wf-orig` text.

### WO-8 Say the model note once per step, not under every field
- surface: web   area: Wayfill step card   files: Wayfill.tsx:83-90,1121-1135
- evidence: "Suggestions need the model on this device. Download it from the menu, or type your answers." renders at 11.2px under every text field (2x in step 1). It shows even when the person has no saved answers (`hasProfile` false), when suggestions could not apply anyway. With "What does this mean?" under every label as well, each field carries 3 extra lines. Screenshots: flow-wayfill-phone-dark.png, guide-wayfill-phone-light-full.png.
- fix: Render `modelNote` once, below the fields, only when `hasProfile` (or a check is possible) and the model is not ready. Phrase it as a single line with an inline "Download" button instead of "from the menu". Raise the type to the 13px caption step (WO-14).
- impact: med   effort: S   demo-visible: yes
- risk/law: The values law says that when no local model exists, the feature says so. It still says so, just once. wayfillAnswers.test expects `suggest-note`; keep one instance.

### WO-9 Collapse the guide notice to one line with details on demand
- surface: web   area: Wayfill guide source notice   files: Wayfill.tsx:952-969, styles.css:407-410
- evidence: In the "ready guide" demo, a 110px pink notice sits above the step. It is 4 lines plus 2 bullets and says "made-up" 3 times ("a made-up example form", "Distill's made-up demo form", "Distill's made-up example form"). On phone it is 225px, pushing the question to y=555 (66% of 844). Screenshot: guide-wayfill-phone-light-full.png.
- fix: Notice = one line: "[book icon] Guide: Application for a residents' parking card · checked by <reviewer> on <date> · [Official instructions]". Draft/demo state shows in the chip. Put notes and the changed-fields count in a `<details>` "About this guide" (open automatically when `changed > 0`). Use `--note-bg` only for draft (warning), plain card ground otherwise.
- impact: high   effort: S   demo-visible: yes
- risk/law: Guide law requires showing reviewed/draft truthfully. Keep `reviewer`/`reviewedOn` visible on the one line and keep draft styling. guides.test.tsx asserts `guide-source`/`guide-notes`.

### WO-10 Cut the stacked header rows on phone so content starts in the top third
- surface: web   area: Workspace compact header   files: Workspace.tsx:386-425, styles.css:525-560
- evidence: At 390x844 the chrome before content is a top bar (52px), the view strip (55px), the breadcrumb row "‹ Home / A form in Czech CS", the "Original Hide|Full" row, and the view toolbar (title + count + chip, wrapping to 2 rows). The Read title starts at y=290 (34%), Recast at y=287, the Wayfill question at y=328 and its first input at y=530. With the guide notice the question is at y=555. Screenshots: article-focus-phone-light.png, flow-recast-phone-light.png, flow-wayfill-phone-dark.png.
- fix: In the compact container, merge the breadcrumb into the top bar (page title truncates beside the mark; Home lives in the drawer). Turn the Original control into one icon button in the top bar ("Original" eye icon, toggles hide/full). Keep the view toolbar to one row: the source chip right-aligned, counts hidden under 30rem. Target: content top <= 180px on 390x844.
- impact: high   effort: M   demo-visible: yes
- risk/law: "One control always returns to the untouched original": the icon button is that control; keep `original-control` test id and an accessible name "Show the original page".

### WO-11 Fix the giant black phone glyph on the letter screen
- surface: web   area: LetterView download state   files: apps/web/src/ui/LetterView.tsx:209-215, chips.tsx:138-140, styles.css:200,268
- evidence: `ModelCard` is reused outside `.workspace`, where `.workspace svg { width:1.125rem; fill:none }` does not apply. The phone icon renders as a ~100x160px solid black rounded rectangle in the middle of the card, at desktop and phone. Screenshots: flow-letter-1-desk.png, flow-letter-1-phone.png.
- fix: Give the icon its own rule: `.ws-model-status svg { width:1.125rem; height:1.125rem; flex:none; fill:none; stroke:currentColor; stroke-width:1.8 }`. Better: add a shared `.icon` class used by every inline SVG (App.tsx NavIcon, Workspace ICONS, chips) so no icon depends on an ancestor.
- impact: high   effort: S   demo-visible: yes
- risk/law: none.

### WO-12 Add the missing icon for "A form with a ready guide"
- surface: web   area: Sidebar Pages   files: apps/web/src/App.tsx:68-75,86-93, sources.ts:6
- evidence: `ICON` has keys form/article/pricing/pasted/pdf/paste but no `guide`, so that nav item renders an empty svg and its text is misaligned with its siblings. Visible on every workbench screenshot (e.g. article-focus-desk-light.png).
- fix: Add `guide: <path d="M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h10" />` (a book), matching the chip-guide book mark.
- impact: med   effort: S   demo-visible: yes
- risk/law: none.

### WO-13 Converge on one design language for Home, Letter and workbench
- surface: web   area: global   files: brand/brand.css:85-108,132-137,170-174,191-206; styles.css:59-77,124-128,203-209
- evidence: Home and Letter use 2px borders, 1.4-1.75rem radii, hard offset shadows in 4 different colours (pink .7rem hero, butter .5rem cards, line-45% .4rem demos, num-shadow .2rem), pill back buttons and Fredoka 66px. The workbench uses 1-1.5px borders, .6rem radii and no shadows (`.workspace .btn { box-shadow:none }`, `.workspace .wf-card { box-shadow:none }`). Moving from Home into a demo feels like a different product. LetterView (a task screen) uses the Home style, not the workbench style.
- fix: Keep the riso personality to brand moments only (Home hero, empty states, the wordmark). Use one card recipe everywhere: 1.5px `--line` border, `--radius` 14px, no offset shadow (or a single `--shadow-print: .3rem .3rem 0 color-mix(in srgb,var(--line) 35%,transparent)` reserved for the one primary card per screen). Restyle `.paste-card`, `.letter-panel`, `.letter-photo img` and `.home .demo` to it. Replace `.letter-back` and `.work .topbar a` pills with `.btn` (one shape).
- impact: high   effort: M   demo-visible: yes
- risk/law: `scripts/check-tokens.mjs` forbids colour literals in brand.css; use tokens only.

### WO-14 Adopt one type scale and one root size
- surface: web   area: global CSS   files: styles.css:38,45-47,195,198 and every font-size; brand.css:98,102,126,156,168,173
- evidence: styles.css declares 30 distinct font-size values (.7, .72, .75, .78, .8, .82, .84, .85, .875, .9, .9375, .94, .95, .97, 1, 1.05, 1.0625, 1.1, 1.15, 1.2, 1.25, 1.35, 1.4, 1.6, 1.65, 1.75rem, ...). brand.css adds 12 more. The root is 18px on Home/Letter (`html{font-size:112.5%}`) but 16px in the workbench (`html:has(.workspace){100%}`), and 106.25% under 480px, so "1rem" means 3 things. Measured first screens use 9-14 distinct computed sizes: pricing-recast-desk-dark 14, guide-wayfill 11 (11.2, 11.52, 12.48, 12.8, 13.44, 14, 14.4, 15, 16, 17, 22.4px).
- fix: Root 16px everywhere. Seven steps: `--fs-caption: .8125rem (13px)`, `--fs-small: .875rem (14px)`, `--fs-body: 1rem (16px)`, `--fs-read: 1.0625rem (17px, reading text)`, `--fs-h3: 1.25rem (20px)`, `--fs-h2: 1.5rem (24px)`, `--fs-h1: 2rem (32px)`, plus `--fs-display: clamp(2.25rem,5vw,3.5rem)` for the Home tagline only. Map .7-.82rem to caption, .84-.95 to small, 1.05-1.15 to read, 1.2-1.4 to h3. Nothing below 13px (today 11.2px notes exist).
- impact: high   effort: M   demo-visible: yes
- risk/law: The extension shares styles.css (side panel). Check its e2e visual snapshots (caption-visual.spec.ts-snapshots) and update them deliberately.

### WO-15 Give brand colours one meaning each
- surface: both   area: theme roles   files: apps/web/src/ui/theme/brand.ts:31-67, roles.ts:7-22
- evidence: Light: `--warn-bg` = butter #FFE66B, which is also the primary-button lettering and Home's card shadow. So an "AI is busy" warning is a full-width saturated yellow bar (form-focus-desk-light.png), the same yellow as decoration. `--note-bg` pink #FFE4F1 is used for info notices, the Format/Example tags, the guide notice and the official-quote box, while pink is also the cloud chip ink and the focus ring. Dark: `--accent` is butter, the same hue as dark `--warn-fg`. Dark `--card` #371C46 on `--bg` #26112F is 1.18:1, and the sidebar is the same #371C46, so cards and sidebar barely separate from the page (form-wayfill-desk-dark.png, flow-wayfill-phone-dark.png).
- fix: Light `--warn-bg` -> a pale butter `color-mix(in srgb, #FFE66B 35%, #FFF8F0)` with a 4px butter-deep left rule. `--note-bg` -> a neutral tint `color-mix(in srgb, var(--fg) 5%, var(--bg))` so pink is reserved for cloud and focus. Dark `--card` -> #3E2350 (target >= 1.35:1 vs bg), and give dark cards a 1px `--line` border at 60%. Format/Example tags -> neutral tint (WO-17).
- impact: med   effort: S   demo-visible: yes
- risk/law: brand.test.ts and the CONTRAST_FLOORS must still pass (`--fg` on `--note-bg` >= 4.5). Derived extension themes are unaffected (roles unchanged).

### WO-16 Make the source chip's tooltip say why it ran where it ran
- surface: both   area: SourceChip   files: apps/web/src/ui/chips.tsx:16-25; reasons from ai.ts
- evidence: The Read view chip says "In the cloud", but its aria-label/tooltip reads "In the cloud. Runs on this device when it can, and uses the cloud only if the device cannot do it." That is the routing policy, not the reason for this run, and at first sight it reads as a contradiction. The tooltip is also hover/focus only, with a 16rem dark box.
- fix: Compose the reason from the run: in_cloud with model `downloadable` -> "Ran in the cloud: the model on this device is not downloaded yet."; `unavailable` -> "Ran in the cloud: this browser has no built-in model."; on_device -> "Ran on this device. Nothing was sent." Keep the ms. Keep the policy sentence for the details in the model card.
- impact: med   effort: S   demo-visible: yes
- risk/law: Strengthens "Say where it ran". Tests on `source-chip` aria-label (surfaces.test.tsx) need the new strings; the source still comes from the SDK response.

### WO-17 Drop the meaningless Format and placeholder hints
- surface: web   area: Wayfill step   files: Wayfill.tsx:1046-1050, 1267
- evidence: Step 1 of the Czech form shows a pink tag "Format Text", and both inputs have placeholder "Text". The model filled `expectedFormat: "Text"`, which tells the person nothing (form-wayfill-desk-dark.png). In the no-AI path, the tag "Format 123456/7890" duplicates "Example 123456/7890" (flow-wayfill-5-beside-1600.png).
- fix: In the render (not the door), hide `expectedFormat` when it case-insensitively equals one of text/string/any/free text, or equals `example`. Never use the format as a placeholder when it is a generic word. Show format and example as one muted caption line ("e.g. 123456/7890") instead of two filled tags.
- impact: med   effort: S   demo-visible: yes
- risk/law: Display only; parseWizard is unchanged.

### WO-18 Make the no-AI fallback read like a guide, and offer to try AI again
- surface: web   area: Wayfill basic path, finish account   files: Wayfill.tsx:40-50,77-81,1169-1225
- evidence: When the cloud returned 429 (it happened during this scan), all 11 steps became `Fill in: "Jméno"`, `Fill in: "Datum narození * ve tvaru DD.MM.RRRR"` ... each with the explanation "This is the form's own label, as written on the page." The reason sits only in the chip's title (hover). There is no retry. On the finish screen each row prints the label twice (`Fill in: "Jméno" Jméno`), and 11 identical "Go to this step" links fill the right column. The heading says "All steps done" while 8 required fields are empty. Screenshots: flow-wayfill-2-filled-1.png, flow-wayfill-6-done-full.png.
- fix: Basic step question = the cleaned label (strip `*` and the hint, which goes to the format caption). Omit the boilerplate explanation. Show a single notice above the steps: "The AI was busy, so these steps use the form's own words. [Try AI again]" (re-run pathWizard). Finish: heading "Check before you send" when any row is `required-empty`, "All steps done" otherwise. Row label once (question; original in `wf-orig` only when different). Make the whole row a button instead of a separate link per row.
- impact: high   effort: M   demo-visible: yes (likely in a live demo if the quota is hit)
- risk/law: wayfill.test.ts:26 and guides.test.tsx:248 assert `Fill in: "..."`; update them. No value leaves the device.

### WO-19 Fix the New layout grid holes and quiet the provenance row
- surface: web   area: Recast   files: apps/web/src/ui/Recast.tsx (NodeView), styles.css:425-446
- evidence: The summary node sits alone in the left half with an empty right half (pricing-recast-desk-light-full.png). Every node ends with "From the page:" and 1-2 bordered source buttons: 8 extra buttons on the first screen (14 buttons in total). Tone labels show internal kind names in caps (SUMMARY, COMPARISON, CHECKLIST, STEPS, KEY FACTS). "Good to know" is rendered as a checklist with real 13x13px checkboxes (targets below 24px) for statements that are not tasks.
- fix: Make `summary` and `keyFacts` nodes `node-wide`, or use `grid-auto-flow: dense`. Replace the source row with one small "Source" icon button per node (opens a popover listing the snippets; still calls `onSource`). Remove the tone label for summary/comparison/steps, and keep it only for warning/deadline callouts, in sentence case. Give checklist checkboxes 1.25rem and a 24px label hit area, or render statements as a bullet list when the node is informational.
- impact: med   effort: M   demo-visible: yes
- risk/law: Validation door unchanged; dropped/kept counts stay on screen. surfaces.test asserts `.src` buttons; keep a button per node.

### WO-20 Add a main landmark and a skip link, and drop the duplicate nav
- surface: both   area: Workspace   files: apps/web/src/ui/Workspace.tsx:364,384,397-405
- evidence: Workbench pages have 0 `<main>` elements (measured on every route; Home has 1). Both the sidebar and the compact strip are `<nav aria-label="Views">` in the DOM. CSS hides one per container size, so only one is exposed at a time, but they share a name and the markup is duplicated. Tab walk at 1280: 15 stops through the sidebar (brand, 5 pages, 3 views, Download, Link Google, language, checkbox, reset, theme) before "‹ Home" in the header. The article itself has no stop. No skip link.
- fix: Wrap `.ws-main` in `<main id="main">`. Add a visually-hidden-until-focus "Skip to content" link as the first child of `.workspace`. Optionally render only one Views nav, chosen by the measured width (`useWidth` already exists). Make the vertical tablist use a roving tabindex (1 stop, arrow keys), which also cuts 2 stops.
- impact: med   effort: S   demo-visible: no
- risk/law: none; workbench.test.tsx queries `role=tab`.

### WO-21 Remove "blocks" jargon and duplicate counts from the header
- surface: both   area: Workspace header and views   files: Workspace.tsx:250-260,422-427
- evidence: "8 blocks read" in the header and "Read · 8 blocks" in the sidebar say the same internal term twice. The language tag "CS" is a boxed code. The visually hidden h2 is "Focus view", while the UI calls it "Read" and the docs call it Distill. Three names for one thing; "Fill a form" / "Fill" / "Form guide" / Wayfill likewise.
- fix: Remove `ws-blocks` from the header. Sidebar sub-lines show only results ("6 steps", "4 sections") or nothing. Show the language as the name "Czech" in muted text (tooltip "The page is in Czech"). Name each view once and reuse it everywhere: Read / Fill / Layout (strip and sidebar), with the h2 matching.
- impact: med   effort: S   demo-visible: yes
- risk/law: none; tests on `ws-meta` may assert text.

### WO-22 Give the dark-mode hero a dark treatment
- surface: web   area: Home hero (dark)   files: brand.css:85-91, Home.tsx:83-85
- evidence: In dark mode a 1232x694 cream illustration covers ~74% of the first screen, a bright slab on the night ground (home-desk-dark.png, home-phone-dark.png).
- fix: After WO-1 shrinks it, in dark wrap the image in a frame with `filter: brightness(.88) saturate(.95)` and a 2px `--line` border instead of the pink offset shadow. Or ship a night variant of the print (`hero-*-night.webp`) chosen via `<picture><source media="(prefers-color-scheme: dark)">` plus the `data-theme` override.
- impact: med   effort: S   demo-visible: yes
- risk/law: none.

### WO-23 Reorder the letter result: deadline and amount first
- surface: web   area: LetterView result   files: LetterView.tsx:300-350, brand.css:204-225
- evidence: The result leads with a 4-line summary at 1.2rem. Then come 4 facts in a 3+1 grid (Amount due orphaned on its own row), then "What to do". Deadline and amount, the two things a person must act on, are the 3rd and 4th facts (flow-letter-3-read-desk-full.png). The topbar has "← Back" plus a theme switch but no Distill mark (the header mark is hidden on all `shell-home-page` screens, brand.css:34).
- fix: Order: source chip, then a 2-up "Deadline / Amount due" row in display type, then "What to do" (numbered), then the summary, then From/About as small facts. Use `grid-template-columns: repeat(2, 1fr)` for facts so they never orphan. Show the header wordmark on the letter screen (`.shell-home-page` only on Home).
- impact: med   effort: S   demo-visible: yes
- risk/law: Keep the "An AI read this from a photo. Check the dates..." line (model output is untrusted); LetterView.test asserts test ids, not order.

### WO-24 Make the letter download and consent copy agree, and hide the chrome://flags string
- surface: web   area: LetterView download/consent   files: LetterView.tsx:206-232,282-288
- evidence: The download state says "This device can read the photo with its own AI once the model is downloaded". One click later, consent says "This device cannot read photos with its own AI yet". The consent card also shows `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` in body text to an end user (flow-letter-2-consent-phone.png).
- fix: Consent copy: "Reading on this device needs the model first. Or send this photo to the cloud: it will contain what the letter shows (names, addresses, amounts)." Move the flag into a `<details>` "For developers: read photos on this device".
- impact: low   effort: S   demo-visible: yes
- risk/law: Consent law: keep the explicit "Send this photo to the cloud" button and the content warning.

### WO-25 Use one primary button per screen with a consistent order
- surface: web   area: Wayfill nav, toolbar   files: Wayfill.tsx:1156-1162,1219-1225, styles.css:203-208
- evidence: The step card row is "Back" (outlined) ... "Skip" (underlined link) and "Next" (filled). The finish row is "Back" and "Show original form" (filled). The toolbar repeats the origin chip, which the finish card shows again ("No AI used" twice on one screen, flow-wayfill-6-done.png). The disabled Next is at 50% opacity aubergine on paper, which reads as greyed-out mauve with low contrast in light mode (#371C46 at .5).
- fix: Keep the chip in the toolbar only. For a disabled primary use `background: color-mix(in srgb,var(--accent) 35%,var(--bg))` with full-opacity `--accent-fg`, or keep Next enabled and show the "Fill in the required answer" note on press (focus the field). Keep the Skip link styling but move it left of Next with 1rem spacing (today .5rem).
- impact: low   effort: S   demo-visible: yes
- risk/law: none.

### WO-26 Make the dead-end states lead somewhere
- surface: web   area: Page loader errors   files: apps/web/src/App.tsx:139-147
- evidence: A bad demo id shows only a pill "← Home" and a full-width yellow bar "That example page does not exist." No brand, no list of examples (state-bad-demo.png). The same shell shows during "Opening the page...".
- fix: Render the workbench shell (sidebar with Pages) with an empty state in the main area: "This example is not here. Pick one:" plus the 4 demo cards. While opening, show `PageSkeleton` inside the shell, not a bare status line.
- impact: low   effort: S   demo-visible: no
- risk/law: none.

## Design system proposal

Grounded in what exists: roles in `apps/web/src/ui/theme/roles.ts`, brand values in `theme/brand.ts`, motion vocabulary
in `ui/styles.css:11-35` (already good: keep it), and the web-only tokens bound by `brand/shell.ts`.

**Root and type** (one root, 16px everywhere; remove `html{font-size:112.5%}` and `html:has(.workspace){100%}`):

| token | size / line-height | use |
|---|---|---|
| `--fs-caption` | 13px / 1.4 | helper text, legend, timestamps (today .7-.82rem) |
| `--fs-small` | 14px / 1.45 | UI labels, buttons, chips, toolbar (today .84-.95rem) |
| `--fs-body` | 16px / 1.5 | form text, card text |
| `--fs-read` | 17px / 1.65 | reading text (Read view, letter summary) |
| `--fs-h3` | 20px / 1.3 | step question on phone, node titles |
| `--fs-h2` | 24px / 1.25 | step question on desktop, section titles |
| `--fs-h1` | 32px / 1.15 | page titles |
| `--fs-display` | clamp(36px, 5vw, 56px) / 1.05 | Home tagline only |

Weights: 400 body, 600 UI and headings (Fredoka 600), 700 only for the primary button and current nav item. Drop 500
and 800 (today 400/500/600/700/800).

**Spacing** (4px base; today 54 distinct paddings and 32 gaps): `--sp-1 4px, --sp-2 8px, --sp-3 12px, --sp-4 16px,
--sp-5 24px, --sp-6 32px, --sp-7 48px, --sp-8 64px`. Content padding `--sp-5`/`--sp-6`; card padding `--sp-4`/`--sp-5`;
stacked controls gap `--sp-3`.

**Colour roles** (keep the role names; change meanings, see WO-15): `--accent` aubergine (light) / butter (dark) for
the primary action only. Butter is not used as `--warn-bg` in light (use a pale butter mix); pink stays for focus and
cloud only; `--note-bg` becomes a neutral 5% fg tint. Dark `--card` #3E2350 (>= 1.35:1 on #26112F). The sidebar keeps
`--side-*` but in dark uses `--ink-night` darker than the cards so the cards separate.

**Radius** (today 32 distinct values): `--r-sm 6px` (tags, kbd, inputs inside dense rows), `--r-md 10px` (buttons,
inputs, seg), `--r-lg 14px` (= today's `--radius`; cards, panels), `--r-pill 999px` (chips and the theme switch only).

**Elevation**: `--shadow-0 none` (default for all cards), `--shadow-print .3rem .3rem 0 color-mix(in srgb, var(--line)
35%, transparent)` (one hero card per screen: the Home start card, the Wayfill step card), `--shadow-pop 0 .5rem
1.5rem color-mix(in srgb, var(--fg) 20%, transparent)` (drawer, popovers, tooltip). Retire the pink/butter/num-shadow
offset shadows outside the Home hero.

**Buttons** (today 4 shapes: home .btn 14px/2px/44px, workspace .btn .6rem/1.5px/36px, pill topbar/back links, theme
pills): one `.btn` = `--r-md`, 1.5px border, min-height 40px (36px `btn-small`, still >= 24px target), weight 600.
Variants: `primary` (filled accent), `secondary` (outlined fg), `quiet` (no border, underline on hover; today
`btn-link`), `danger-quiet` (for Forget/Delete). Back/Home links become `.btn secondary` with a chevron.

**Chips** (today 8: device, cloud, agent, model-available, guide, guide-draft, guide-demo, basic, plus ws-badge; `chip-basic`
has no CSS at all): one `.chip` (pill, 1.5px border, `--fs-small`), with shape-coded marks kept as they are (round
device, diamond cloud, square agent, book guide). Status variants: `source-*` (the three law chips), `guide`
(solid/dashed draft/dotted demo), and `neutral` (No AI used, counts). Badge (`ws-badge`) becomes `neutral` with a count.

**Icons**: one `.icon` class (1.125rem, stroke 1.8, `fill:none`, `stroke:currentColor`) on every inline SVG, so no icon
depends on `.workspace svg` (the cause of WO-11).

## Screenshots

All under `<scratch>/ui-scan/web-opus\`

- home-desk-light.png / home-desk-dark.png: first screen at 1280x900, all illustration, no action (WO-1, WO-22)
- home-desk-light-full.png: whole Home, 10 cards, 3 "Or ..." entries, repeated privacy copy (WO-2, WO-3)
- home-phone-light.png / home-phone-dark.png / home-phone-light-full.png: phone Home, primary button below the fold
- form-wayfill-desk-light.png: Wayfill loading skeleton (cloud takes 7-9s); model card is the only primary
- form-wayfill-desk-dark.png: Wayfill step 1 dark: Czech toolbar title, "Format Text", per-field model notes (WO-7, WO-8, WO-17)
- form-wayfill-phone-light.png / form-wayfill-phone-dark.png (+ -full): phone Wayfill
- guide-wayfill-desk-light.png / -dark / -full: ready-guide demo: 4-line guide notice, misaligned inputs (WO-9, WO-7)
- guide-wayfill-phone-light.png / -dark / -full: question at y=555 on phone (WO-9, WO-10)
- article-focus-desk-light.png / -dark / -full: Read view, "8 blocks read" twice, missing guide icon (WO-12, WO-21)
- article-focus-phone-light.png / -dark / -full: phone Read, 290px of chrome (WO-10)
- form-focus-desk-light.png / -dark / phone: Read on the Czech form with the cloud 429 "AI is busy" saturated warning (WO-15)
- pricing-recast-desk-light.png / -dark / -full: New layout, grid hole, 8 provenance buttons, caps kind labels (WO-19)
- pricing-recast-phone-light.png / -dark / -full, flow-recast-phone-light.png / -dark / -full, flow-recast-desk-dark.png: Recast on phone and dark
- flow-wayfill-1-step1.png / -full: Wayfill step 1 in the no-AI fallback after a 429
- flow-wayfill-2-filled-0..2.png: typing; nothing visible changes at 1280 (no Beside) (WO-6, WO-18)
- flow-wayfill-3-later.png, flow-wayfill-4-1600.png: later step; at 1600 Beside becomes available
- flow-wayfill-5-beside-1600.png: original beside the guide, fields filling (the effect 1280 cannot show) (WO-6)
- flow-wayfill-6-done.png / -full: finish account: "All steps done" with 8 required empty, doubled labels, 11 links (WO-18, WO-25)
- flow-wayfill-phone-dark.png / -full: phone dark Wayfill, low card/ground separation (WO-15)
- flow-phone-drawer-dark.png: phone drawer: model card, account, settings, theme in one column (WO-4, WO-5)
- flow-letter-1-desk.png / flow-letter-1-phone.png: letter download state with the giant black phone glyph (WO-11)
- flow-letter-2-consent-desk.png / -phone.png: consent copy contradicting the step before; chrome://flags string (WO-24)
- flow-letter-3-read-desk.png / -full / -phone / -phone-full: letter result, deadline and amount buried (WO-23)
- kbd-home-tab5.png, kbd-workspace-tab22.png: keyboard walk (15 sidebar stops before content, no skip link) (WO-20)
- state-article-aifail.png, state-bad-demo.png, state-page-no-paste.png: error and dead-end states (WO-26)

Metrics: metrics-home.json, metrics-form-wayfill_guide-wayfill_article-focus_pricing-recast_form-focus.json (same folder).
Scripts: ..\wo-scripts\shots.cjs, flows.cjs, probe.cjs, probe2.cjs.
