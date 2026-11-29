# UI/UX scan - Distill WEB app (scanner: web-fable, prefix WF)

Scanned the running dev app (`npm run dev -w @distill/web -- --port 5202`, real `.env`, Playwright Chromium, no Gemini Nano so
every AI result ran in the cloud and the model card showed "ready to download"). Viewports 1280x900 and 390x844, light and
dark, plus 1440x900, 1920x1080 and 1280x720. Keyboard walk on Home, Fill a form, Read, New layout. Repo untouched
(`git status` unchanged). Server on 5202 stopped.

Screenshot folder (called `S/` below):
`<scratch>/ui-scan/web-fable\`
Raw numbers: `S/metrics1.json`, `S/metrics-flows.json`, `S/kb.json`.

## Verdict

1. **Every screen says everything at once.** Fill a form, step 1, 1280x900: 330 words, 19 buttons, 35 focusable controls, progress
   shown 4 times, the same 18-word model note under every field, and a 14-control sidebar that never changes. Nothing is disclosed
   progressively; each privacy/trust fact is repeated instead of placed once.
2. **No scale, so nothing ranks.** `ui/styles.css` + `brand/brand.css` hold 36 distinct font sizes, 28 radii, 60+ padding values,
   25 ad-hoc `color-mix` tints, and two parallel button/chip/card systems (`.btn` vs `.workspace .btn`). A workspace screen renders
   10-13 font sizes, ten of them between 11 and 15 px, so labels, hints, meta and body all look like the same grey small print.
3. **The first 10 seconds are spent on chrome, not on the product.** Home's first screen at 1280x900 is 77% illustration with 20 words
   and zero task controls (the paste box starts at y=845). In the workbench the best proof (messy original beside the clean result)
   is off by default and impossible below a 1348 px window; on a phone 37% of the first screen is five stacked bars.
   Plus four visible defects a judge can hit (WF-1..WF-4).

## Findings

Ranked by impact. "Law" names refer to CLAUDE.md.

### WF-1 Make the "Link your Google account" button visible in the light theme
- surface: both   area: sidebar Settings / AccountLine   files: apps/web/src/ui/Workspace.tsx:521-525, apps/web/src/ui/styles.css:203 (`.workspace .btn` uses `color: var(--fg)` / border `var(--fg)`), :285-290
- evidence: In light theme the button is aubergine text + aubergine border on the aubergine sidebar: measured contrast 1.00:1 (`S/kb.json` -> `contrast.wayfill.light`). It shows as an empty 40 px gap between "Account" and "I read in" (`S/demo-form-wayfill.desk.light.png`), yet it is tab stop 11 and clickable. In dark it is visible (`S/demo-form-wayfill.desk.dark.png`).
- fix: Add `.ws-side .btn { color: var(--sb-fg); border-color: var(--sb-line); } .ws-side .btn:hover:not(:disabled) { background: var(--sb-hover); }` (the model card already resets to `--bg/--fg`, so exclude it: `.ws-side .ws-model .btn` keeps its current colours). Add a test in `ui/theme/brand.test.ts`-style: `--side-ink` on `--side-ground` >= 4.5.
- impact: high   effort: S   demo-visible: yes (the Google-link feature is in the README's judge path)
- risk/law: none (extension keeps role defaults because `--sb-fg` defaults to `--fg`).

### WF-2 Size the model-card icon outside the workbench (black blob on the letter screen)
- surface: web   area: Read a letter, "download" phase   files: apps/web/src/ui/chips.tsx:121 (svg), apps/web/src/ui/styles.css:200 (`.workspace svg` is the only rule that sizes it), :268; apps/web/src/ui/LetterView.tsx (case "download")
- evidence: `LetterView` renders `<ModelCard>` outside `.workspace`, so the phone icon has no width/height/fill rule: it paints as a solid black ~100x160 px rounded rectangle that pushes the status text to the side (`S/flow-letter-1-state.desk.light.png`, same on phone/dark).
- fix: Move the icon rule to the component: `.ws-model-status svg { width: 1.125rem; height: 1.125rem; flex: none; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }`. In the letter panel also hide the legend (see WF-9) so the card is: status line + "Download the model" button.
- impact: high   effort: S   demo-visible: yes (on any machine whose model is "downloadable")
- risk/law: none (model state stays shown).

### WF-3 Put the action on Home's first screen: shrink the hero, lead with paste + one example
- surface: web   area: Home   files: apps/web/src/Home.tsx:80-141, apps/web/src/brand/brand.css:80-101 (`.hero-print`, `.hero-copy`, `.tagline`)
- evidence: 1280x900 first screen: 20 words, 0 task controls, only the theme switch (`S/home.desk.light.png`; metrics `home.desk.light`: wordsView 20, interactiveView 0). The hero image is 1234x694 px = 77% of the viewport; the paste label starts at y=845. 1920x1080 is the same (49 words, textarea cut at the fold, `S/wide-home.1920.png`). Whole page = 2.9 screens, 303 words, 7 cards. Phone is fine (hero 150 px, `S/home.phone.light.png`).
- fix: Two-column hero above the fold at >= 901 px: left column = wordmark (h1, ~220 px wide), tagline at `clamp(2rem, 3.6vw, 3rem)`, the lead sentence, then the paste card; right column = the illustration at `max-height: min(52vh, 460px); object-fit: cover; object-position: right center`. Drop `.hero-mark` overlay on desktop (wordmark moves to the left column; un-hide `.shell-home` is not needed). Target: textarea, "Make it clear" and the first example link all inside 900 px. Keep the current stacked layout <= 900 px.
- impact: high   effort: M   demo-visible: yes (first frame of the video)
- risk/law: Home.test.tsx (queries by testid/label; keep them). Hero `alt` text stays.

### WF-4 Give Home one primary path: merge the three "Or ..." cards and cut the repeated privacy copy
- surface: web   area: Home   files: apps/web/src/Home.tsx:100-185 (paste form, pdf-open, letter-open, examples, STEPS at :15-28, footer :178-185)
- evidence: Five equal-weight ways to start in 7 cards: paste, "Or fill in a PDF form", "Or read a letter from a photo", "Or try an example page" (4 cards). Three headings start with "Or". The device/privacy promise is written 6 times on one page (PDF card "never uploaded", letter card "read on this device first ... never saved", 3 How-it-works steps, footer "What you type in a form stays on your device"). The paste label says "the text or HTML of a page, or a letter" (HTML is jargon) (`S/home.desk.light.full.png`).
- fix: (a) One input card titled "Start with your own" containing the textarea + primary "Make it clear", and under it one row of two secondary buttons: "Open a PDF form" and "Photo of a letter", with one 12-word caption for both: "Files open on this device. Nothing is uploaded unless you say so." Delete the two separate cards. (b) Label -> "Paste a page, a form or a letter". (c) Examples: h2 "Try an example" (no "Or"), keep 4 cards but replace "Opens in Fill a form ->" with the verb: "Fill it in ->", "Read it ->", "See the layout ->"; mark the first card as the suggested start (butter border + "Start here"). (d) How it works: keep the 3 titles, cut each body to <= 12 words ("Uses your browser's built-in AI when it has one." / "Otherwise the cloud reads the page and the form's questions." / "What you type is never sent or saved online."). (e) Footer: keep extension link + privacy link, delete the repeated "What you type..." sentence. Target: <= 180 words (from 303), <= 2.0 screens at 1280x900.
- impact: high   effort: M   demo-visible: yes
- risk/law: "Values never leave the device" copy must stay once (How it works #3). Home.test.tsx asserts `open-pdf`, `letter-card`, `open-letter`, `privacy-link`, `home-note`, `demo-*` testids: keep them on the moved elements.

### WF-5 Show the original beside the result by default, and make it possible at 1280
- surface: web   area: Workspace header / original pane   files: apps/web/src/ui/Workspace.tsx:24 (`BESIDE_MIN_WIDTH = 1100`), :120-128 (default layout: only `wayfill` opens beside), :460-484 (OriginalControl); apps/web/src/ui/styles.css:201 (sidebar 15.5rem), :349 (stepper 16.5rem)
- evidence: The convincing picture is `S/wide-focus.1920.png` (cookie bar, nav, ad on the left; clean text on the right) and `S/wide-wayfill.1440.png` (form with the current fields ringed on the left, step on the right). But main must be >= 1100 px, i.e. window >= 1348 px: at 1280x900 the "Beside" option does not exist and "Fill a form" opens with only Distill (`S/demo-form-wayfill.desk.light.png`). Read and New layout never open beside by default, so "A cluttered article" shows a tidy article and no clutter: the before/after is invisible (`S/demo-article-focus.desk.light.png`).
- fix: (1) `BESIDE_MIN_WIDTH = 880`. (2) Collapse the sidebar to a 3.5rem icon rail automatically while the original is beside and the workspace is < 1500 px wide (reuse `.ws-strip` icons vertically; brand mark becomes the drip glyph; model state = one dot with `title`/aria-label; expand on hover/focus or a pin button). (3) Default `layout = "beside"` for every tab when `canBeside` and the person has no stored choice (line 124). (4) Record the demo at >= 1440 px wide.
- impact: high   effort: M   demo-visible: yes
- risk/law: "The original page is never lost" - strengthened. workbench.test.tsx / surfaces.test.tsx assert the default mode per tab and the 1100 threshold: update expectations. Model state law: the rail must still expose the state (dot + label), see WF-9.

### WF-6 Cut the step card to question -> field -> Next (remove the repeats)
- surface: both   area: Fill a form, step card   files: apps/web/src/ui/Wayfill.tsx:936-943 (toolbar), :1026-1032 (progress label + kicker), :1047-1052 (format chip), :1056-1059 (label row), :1122-1135 (field-tools note), :1149 (need note), :1151-1154 (remember), :1227-1240 (kept/saved notes); apps/web/src/ui/Wayfill.tsx:83-90 (`modelNote`)
- evidence: Step 1 at 1280x900 (`S/demo-form-wayfill.desk.light.png`, metrics `demo-form-wayfill.desk.light`): 330 words in view, 19 buttons, 35 focusable, 10 font sizes. Progress appears 4x ("7 steps" in the sidebar, "0 of 7 answered", the stepper, "Step 1 of 7"). Per field the card stacks 6 things: foreign label, "(required)", "label on the form", "What does this mean?", the input, and an 18-word note "Suggestions need the model on this device. Download it from the menu, or type your answers." - printed twice on step 1 at 11.2 px. Then "Fill in the required answer to continue, or skip this step.", a "Remember my answers..." checkbox on every step, a "Format Text" chip that says nothing, and below the card a 26-word storage note + "Forget my answers" + "My form words (0)".
- fix: (1) Delete `.wf-kick` on wide (the stepper already shows the step); keep `.wf-bar` on narrow. Delete "N of M answered" from the toolbar on wide (keep it only when the stepper is hidden). (2) Field label row -> one muted caption under the question: "On the form: Jméno" (`.wf-orig`, 12 px), with "(required)" only as `required` + a red-free "*"-less word in the aria-label; for single-field steps do not print the label as a bold line at all. (3) `modelNote`: show once per card, not per field, and only after the person focuses a field; shorten to "Suggestions need the on-device model (see Menu)." Hide entirely when `model.state === "unavailable"` except once on step 1. (4) Hide the Format chip when `expectedFormat` is one generic word ("Text", "Number") - keep when it carries a pattern. (5) `wf-need`: drop the sentence; the disabled Next gets `aria-describedby` to a visually-hidden copy and `title="Answer the required field, or skip"`. (6) "Remember my answers" -> show on step 1 and on the done screen only (state is already global). (7) The two `.wf-saved` notes + "My form words" -> one `<details class="wf-foot"><summary>Your answers stay on this device</summary>` holding the kept note, "Forget my answers", saved count / "Delete them" and My form words. Target for step 1: <= 150 words in the view column, <= 8 controls inside the card.
- impact: high   effort: M   demo-visible: yes
- risk/law: "Values never leave the device" disclosure stays (inside the details, plus Home). "Say where it ran": the source/guide chip stays in the toolbar. Tests: wayfillPage.test.tsx, wayfillAnswers.test.tsx, wayfillWords.test.tsx assert `wf-answered`, `suggest-note`, `wf-kept`, `wf-saved-answers`, `form-words` testids - keep the testids, adjust visibility expectations.

### WF-7 Establish one type scale and delete the in-between sizes
- surface: both   area: all   files: apps/web/src/ui/styles.css (30 distinct `font-size` values: .7, .72, .75, .78, .8, .82, .84, .85, .875, .9, .9375, .94, .95, .97, 1, 1.05, 1.0625, 1.1, 1.15, 1.2, 1.25, 1.35, 1.4, 1.6, 1.65, 1.75 rem + 3 %), apps/web/src/brand/brand.css (12 more: .8, .84, .875, .9, .92, 1.15, 1.2, 1.25, 1.3, 1.45 rem + 2 clamps)
- evidence: Rendered sizes on one workspace screen: 11.2, 11.5, 12, 12.5, 12.8, 13.1, 13.4, 14, 14.4, 15, 16, 16.8, 17, 18.4 px (New layout, 13 sizes; Fill a form 10-11). Ten steps between 11 and 15 px cannot be told apart, so nothing reads as "secondary" vs "body". Text at 11.2-11.7 px exists (`small` inside `.field-tools`, `kbd`, `.ws-tag`, the "Saves this label..." caption). The letter result uses 10 sizes on a 116-word screen. Three root sizes are in play: 18 px (Home/letter), 17 px (phone Home), 16 px (workspace).
- fix: Add tokens to `:root` in styles.css and replace every literal (see "Design system proposal"): `--text-xs: .75rem` (12 px, only tags/kbd/uppercase eyebrows), `--text-sm: .875rem` (14 px, hints/meta/chips/buttons-sm), `--text-md: .9375rem` (15 px, UI body), `--text-lg: 1.0625rem` (17 px, reading + step explanation), `--text-xl: 1.25rem` (20 px, section/card titles), `--text-2xl: 1.5rem` (24 px, step question, page title). Mapping: .7/.72/.75/.78 -> xs; .8/.82/.84/.85/.875/.9 -> sm; .9375/.94/.95/.97/1 -> md; 1.05/1.0625/1.1 -> lg; 1.15/1.2/1.25/1.35 -> xl; 1.4/1.6/1.65/1.75 -> 2xl. Minimum rendered text 12 px. Nested `<small>` inside already-small containers must set the token explicitly (that is where 11.2 px comes from). Extend `scripts/check-tokens.mjs` to fail on a `font-size` literal outside the token block.
- impact: high   effort: M   demo-visible: yes (overall calm)
- risk/law: none; visual only. The extension shares styles.css - check the side panel at 360 px after the change.

### WF-8 Merge the two button/chip/card systems into one set of variants
- surface: both   area: buttons, chips, cards, notices   files: apps/web/src/ui/styles.css:59-77 (`.btn`: 2.75rem tall, 2px border, radius 14px, weight 700, hard shadow on primary) vs :203-208 (`.workspace .btn`: 2.25rem, 1.5px, .6rem, 600, no shadow; `.btn-small` defined twice: 2.25rem/.9rem and 2rem/.875rem); :82-85 vs :209 (chip 2px/.85rem vs 1.5px/.84rem); :106-110 vs :210 (notice 6px vs 4px bar); :125-128 vs :365, :426 (card 2px + offset shadow vs 1px no shadow); brand.css:76-80, :191-194 (a third pill button for "Back"/"Home"), :38-49 vs :63-69 (two theme-switch skins)
- evidence: Rendered radii per workspace screen: 12-13 distinct (4.8, 6.4, 7.2, 8, 8.4, 8.8, 9.6, 10.4, 12, 14, 16 px, 50%, 1px); CSS has 21 radius literals in styles.css + 11 in brand.css. Same screen shows three button looks: "Next" (filled), "Back" (outlined 1.5px), "Skip"/"What does this mean?"/"Forget my answers"/"Go to this step" (underlined bold text that looks like a link but is a button), plus "Save to my form words" (outlined small). The done screen has 11 underlined bold "Go to this step" (`S/flow-wayfill-done.desk.light.png`).
- fix: Define variants once, sized by a `data-size`/modifier, and delete the `.workspace` overrides: `.btn` (secondary: 1.5px `--line-strong` border, radius `--radius-md` 10px, weight 600), `.btn-primary`, `.btn-quiet` (no border, no underline, `--muted` -> `--fg` on hover, for Skip/Forget/Go to step/What does this mean), sizes `.btn-lg` 44px (Home only, may keep the offset shadow via `.shell-home-page .btn-primary`), default 36px, `.btn-sm` 32px. Remove `.btn-link` underline styling from buttons (links stay underlined, buttons never). One `.chip` (1.5px, 14px text, 24px tall) with modifiers `chip-on_device|in_cloud|agent` (law) and `chip-neutral` (No AI used / guide). One `.card` (1px hairline, radius 14px, no shadow) + `.card-print` (2px + offset shadow) used only on Home/letter. One `.notice` (4px bar).
- impact: high   effort: M   demo-visible: yes
- risk/law: Source chip shapes (round/diamond/square marks) must stay - they carry the where-it-ran law without colour. Tests query by role/testid, not class, except a few `.btn-primary` selectors in e2e: grep before renaming.

### WF-9 Quiet the sidebar: status line instead of a 5-line model card, settings behind one disclosure
- surface: both   area: sidebar (model card, account, settings, theme)   files: apps/web/src/ui/Workspace.tsx:330-334, :531-549; apps/web/src/ui/chips.tsx:112-142 (ModelCard, legend, APP_CHECK_WORDS); apps/web/src/ui/styles.css:263-290
- evidence: The sidebar holds 14-16 tab stops and ~75 words on every screen and never changes with the task: 5 page links, 3 views (each with a count: "8 blocks", "7 steps", "Made when you open it" and a `kbd` 1/2/3), a cream model card (status, "Download the model", legend "On this device / In the cloud / Verified with App Check (debug token) / Each result shows where it ran."), Account, "I read in", "Offer the new layout", "Reset settings", Auto/Light/Dark. Its content is 960 px tall: at 1280x900 the theme switch is below the fold and at 1280x720 so is "Reset settings" (`S/short-720-wayfill.png`; `kb.json.sidebar720` = scrollH 960 / clientH 720). The cream card is the highest-contrast object on screen and competes with the step card. The legend repeats what every result's chip already says.
- fix: (1) Model card -> one row on the sidebar ground: state dot + "On-device AI: ready | not downloaded | downloading 42% | none on this device", with "Download" as a small button on the same row when `downloadable`, the progress bar under it when `downloading`. Keep `data-testid="model-state"`, `data-state`, `role="status"`. (2) Legend + App Check line + "Each result shows where it ran" + ProviderChoice move into `<details><summary>Where results are made</summary>`; "Verified with App Check (debug token)" -> "Cloud requests are verified (App Check)" with the mode in a `title`. (3) Account, language, "Offer the new layout", Reset, theme -> one `<details class="ws-settings"><summary>Settings</summary>` pinned at the bottom, closed by default; language shows in the summary ("Settings - English"). (4) View sub-labels: drop "8 blocks" and "Made when you open it"; keep only informative ones ("7 steps", "No form on this page", "Switched off"). (5) `kbd` hints: show only on `:hover`/`:focus-visible` of the tablist.
- impact: high   effort: M   demo-visible: yes
- risk/law: "Say where it ran ... and the local model state while it matters": the state row stays always visible; chips unchanged. Tests: surfaces.test.tsx / account.test.tsx look for `model-state`, `app-check`, `account`, `account-link`, `theme-switch` - they must still be in the DOM (inside closed `<details>` is fine for testing-library, but Playwright e2e `toBeVisible` checks need the details opened first).

### WF-10 One header row: page name, quiet meta, and a clearer original switch
- surface: both   area: Workspace header + view toolbar   files: apps/web/src/ui/Workspace.tsx:360-375, :460-484; apps/web/src/ui/Wayfill.tsx:937-943; apps/web/src/ui/FocusView.tsx:150-166; apps/web/src/ui/Recast.tsx:213-221; apps/web/src/ui/styles.css:301-329, :553-555
- evidence: Two sticky bars (48 + 46 px) before content on desktop; on phone five rows: Menu/brand (52), view strip (55), breadcrumb (44), "Original Hide|Full" (44), toolbar title + "0 of 7 answered" + chip on a second line (64), then the progress bar: the step card starts at y=310 of 844 = 37% chrome (`S/flow-wayfill-step1-top.phone.light.png`). The header prints "‹ Home / A form in Czech [CS] 8 blocks read": "8 blocks read" is internal vocabulary (also in the sidebar), a pasted page shows "[UND]" (`S/flow-paste-focus.desk.light.png`). The form's title is a third name on screen (sidebar page, h1, toolbar h2). The original control is a segmented control whose selected option reads "Hide" - a state named after an action.
- fix: (1) Remove `.ws-blocks`; show the language as words in the tag's `title` only and hide the tag when `lang === "und"` or equals the reader language. (2) Rename control: label "Original page", options "Off / Beside / Only" (titles unchanged). On compact, move it into the same row as the title (right-aligned, 32 px tall) - one row saved. (3) Fill-a-form toolbar on compact: title + chip on one line (truncate title with ellipsis), move "N of M answered" into the `.wf-bar` label ("Step 1 of 7 - 0 answered"). (4) Read toolbar: drop the trailing hint text ("Clear and complete") - it is already each option's `title`. (5) Compact: make `.ws-mtop` 44 px and non-sticky; only `.ws-strip` sticks. Target phone chrome <= 200 px.
- impact: high   effort: M   demo-visible: yes
- risk/law: "The original page is never lost": the control stays, one click, always present. Tests reference `original-hide|beside|full` testids - keep ids, change only visible labels (workbench.test.tsx asserts the label text "Hide"/"Beside"/"Full": update).

### WF-11 Make the finish screen a verdict, not an 11-row table
- surface: both   area: Fill a form, done   files: apps/web/src/ui/Wayfill.tsx:1169-1224; apps/web/src/ui/styles.css:383-390
- evidence: `S/flow-wayfill-done.desk.light.png`: heading "All steps done" although one required field is empty and two were skipped; 478 words, 27 buttons, 1.5 screens (phone 2.2 screens, `S/flow-wayfill-done.phone.light.png`). 11 rows, each with its own "Go to this step"; the question text repeats per field ("What is your permanent residential address?" x3, "first and last name" x2); 8 rows say "In the form". The one row that matters ("Required, and still empty") is at the very bottom, same weight as the rest. The stepper beside it turns pale for all steps, done ones included.
- fix: (1) Heading by outcome: "Ready to send" (all required filled, no page errors) / "1 answer still needed" (warn colour, lists only those rows, each with a primary-ish "Answer it" button). (2) Summary line with counts as 3 neutral chips: "8 filled - 2 left empty - 1 needed". (3) Group rows by step (question once, fields under it as `label: value`), problems first; rows that are fine go inside `<details><summary>See all 8 answers</summary>`, open by default only on wide. (4) One "Edit" quiet button per step group instead of per field. (5) Primary action order: [Show original form] primary when ready; when something is needed the primary is "Answer it". (6) Keep the stepper at full opacity for done steps.
- impact: high   effort: M   demo-visible: yes (the end of the main demo flow)
- risk/law: `finishAsk` "Continue anyway" confirm stays. "No AI used" chip stays (says where it ran: nowhere). Tests: wayfillAnswers.test.tsx uses `account-row`, `account-count`, `account-go`, `data-status` - keep per-field rows in the DOM (inside the details) with the same attributes.

### WF-12 Do not show a blank panel for `#/demo/<id>/handrail` on the web
- surface: web   area: routing / Workspace   files: apps/web/src/App.tsx:14-20 (`TABS` includes "handrail"), apps/web/src/Home.tsx:13 (`OPENS.handrail`), apps/web/src/ui/Workspace.tsx:240 (view only added when `handrail !== undefined`), :437
- evidence: `http://localhost:5202/#/demo/article/handrail` renders the header and an empty main area: no tab selected, no message (`S/demo-article-handrail.desk.light.png`, 108 words all chrome). Pressing "4" does nothing, but an old link or a typed URL lands here.
- fix: In `Workspace`, when `tab === "handrail" && handrail === undefined` call `setTab("focus")` in an effect (also covers the extension without the bridge). In `App.parseHash` keep accepting the segment (dev `?handrail=fake` uses it).
- impact: med   effort: S   demo-visible: only by accident
- risk/law: none. Add a case to App tests.

### WF-13 Say why Fill a form fell back to basic steps, and offer the AI again
- surface: both   area: Fill a form, fallback path   files: apps/web/src/ui/Wayfill.tsx:351-356 (PathChip), the `pathWizard` basic branch above it, :936-943
- evidence: When the cloud answered 429 during the scan, the form opened as 11 steps titled `Fill in: "Jméno"`, `Fill in: "Rodné číslo * 9 nebo 10 číslic, s lomítkem nebo bez"`, explanation "This is the form's own label, as written on the page." The only signal is a neutral "No AI used" chip in the corner; no sentence, no "Try again" (`S/kb-wayfill-after-tabs.desk.light.png`). A judge who hits a busy model sees the product's main promise (English steps) missing with no explanation. Read and New layout do show "The AI is busy right now. Try again in a moment." (`S/demo-article-recast.phone.light.png`).
- fix: When `origin.kind === "basic"` because of an AI error, render one `.notice` above the grid: "The AI is busy, so these are the form's own labels, one per step. [Try again]" (retry bumps `nonce`). When basic because AI is off/unavailable, one line without retry. Step title for basic steps: the label only (no `Fill in: "..."` wrapper), with `lang` set.
- impact: med   effort: S   demo-visible: yes if the model is busy while recording
- risk/law: none (falls back, says so). wayfillPage.test.tsx asserts `origin-chip` - keep.

### WF-14 One error notice per failure, not two stacked
- surface: both   area: New layout -> focus fallback   files: apps/web/src/ui/Recast.tsx:197 (`AiProblem ... "Here is the focus view instead."` + `{fallback}`), apps/web/src/ui/FocusView.tsx:169
- evidence: `S/demo-article-recast.phone.light.png`: yellow "The AI is busy right now. Try again in a moment. Here is the focus view instead. [Try again]" then the Reading-level toolbar, then a second yellow "The AI is busy right now. Try again in a moment. Showing the page as written. [Try again]". Two warnings + two retry buttons = 150 px of yellow before any content on a phone.
- fix: Pass a prop to the fallback FocusView (`quietErrors`) so that inside Recast's fallback it does not start its own simplify run nor print its own AiProblem; render the text "as written" with the level control hidden. Recast's single notice: "The AI is busy, so here is the page as written. [Try again]".
- impact: med   effort: S   demo-visible: yes on a busy model
- risk/law: "nothing valid -> fall back to the focus view" preserved.

### WF-15 Explanations under the field, full width, with a readable save line
- surface: both   area: Fill a form, "What does this mean?"   files: apps/web/src/ui/wayfillWords.tsx:91-120; apps/web/src/ui/Wayfill.tsx:1056-1060; apps/web/src/ui/styles.css:371-380
- evidence: `S/flow-wayfill-step1-filled.desk.light.png`: the pink explanation opens between the label and its input, so in the two-column step the left input drops 195 px below the right one; the card grows from 450 to 615 px. Inside: body text, a cloud chip mid-sentence, an outlined "Save to my form words" button, and an 11.7 px caption wrapping around the button ("Saves this / label and its explanation to your account. Never / your answers."). "What does this mean?" sits above every input as a bold underlined line (2 on step 1).
- fix: Render `FieldMeaning` after the input (order: caption, input, then meaning). Trigger = a 24x24 quiet "?" icon button at the right end of the label row with `aria-label="What does Jméno mean?"` (keep `data-testid="meaning-ask"`). Result = an inline note spanning `grid-column: 1 / -1`, text 14 px, chip at the end of the line, then a quiet button "Save to my form words" with `title="Saves this label and its explanation to your account. Never your answers."`; the caption text appears only after saving ("Saved. Only the label and its meaning, never your answers.").
- impact: med   effort: S   demo-visible: yes
- risk/law: source chip stays on the explanation. "Firestore never stores a value" sentence remains reachable (title + post-save line). wayfillWords.test.tsx testids unchanged.

### WF-16 On a form page, Read should point to Fill a form instead of flattening the fields
- surface: both   area: Read view on pages with a form   files: apps/web/src/ui/FocusView.tsx:167-190; apps/web/src/ui/Workspace.tsx:230-236 (knows `page.formCount`)
- evidence: `#/demo/form/focus` renders the form as bullet lists: "First name * / Last name * / Date of birth * - format DD.MM.YYYY / Birth number * - 9 or 10 digits, with or without a slash / Nationality *" (`S/demo-form-focus.desk.light.png`). Unreadable, and the sidebar's "A form is on this page" is 12.5 px.
- fix: When `page.formCount > 0`, show one call-to-action row at the top of Read: "This page has a form. [Fill it in step by step]" (primary small button -> `pick("wayfill")`). Render list items that contain " / " separators as separate `<li>`s (split on " / " in `BlockView` for `list` blocks coming from form fieldsets) or simply collapse form-derived blocks under `<details><summary>The form's fields (11)</summary>`.
- impact: med   effort: S   demo-visible: yes if the presenter clicks Read on the form
- risk/law: none.

### WF-17 New layout: full-width summary, quieter sources, one icon action
- surface: both   area: Recast   files: apps/web/src/ui/Recast.tsx:10-30 (sources), :60-80 (NodeView), :176-178, :213-229; apps/web/src/ui/styles.css:425-446
- evidence: `S/demo-pricing-recast.desk.light.full.png`: the Summary card takes one of two columns and leaves a 475 px hole beside it; every card ends with "From the page:" + 1-3 outlined pills with truncated text ("Feature | Basic | Family |...", "The city council voted 9 to...") = 7-11 extra buttons per page (16-17 buttons on screen for the article); "Rebuild the layout" is an outlined button next to the chip and reads as the main action. Card titles are 18.4 px, eyebrow 12 px uppercase, key facts values use the display font at 16.8 px: 13 font sizes on this screen.
- fix: (1) `summary` kind gets `.node-wide`. If the last row has one orphan card, make it wide too (`.layout-grid > :last-child:nth-child(even)` after wides is unreliable - compute in `Recast` and add the class). (2) Sources: replace the pill row with one quiet link per card, right-aligned in the eyebrow row: "Source" (1 block) or "Sources (3)" opening a small list; keep `onSource` behaviour. (3) "Rebuild the layout" -> quiet icon button (circular arrows) with the same label as `aria-label`/`title`, testid kept. (4) Toolbar text: "5 sections" (drop "built from the page"); when `dropped > 0`: "5 sections - 2 left out" where "2 left out" is the `<summary>` of the existing why-details.
- impact: med   effort: M   demo-visible: yes
- risk/law: "unknown kinds dropped AND counted on screen": the count stays in the toolbar. Source links keep provenance. surfaces.test.tsx asserts `recast-count` text - update.

### WF-18 Letter result: lead with deadline and amount, fix the orphan fact, drop developer text
- surface: web   area: Read a letter   files: apps/web/src/ui/LetterView.tsx:169-183 (layout), :215-229 (consent), :268-274 (FlagHint), :300-345 (Reading); apps/web/src/brand/brand.css:189-225
- evidence: `S/flow-letter-4-result.desk.light.png`: four facts in a 3-column auto-fit grid leave "Amount due" alone on a second row; "From" and "About" (the letter's own Czech words) get the same weight as the deadline; "What to do" - the answer - starts at y=594. 10 font sizes for 116 words. The consent panel prints `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` in monospace to an end user (`S/flow-letter-2-consent.desk.light.png`). The screen has no wordmark (Header hides it on `.shell-home-page`), only a floating theme switch and a pill "Back" that looks unlike any other button. Photo caption "Kept on this device only while this page is open." is fine.
- fix: (1) Order: chip + language row, summary (17 px), then a 2-up highlight row with only Deadline and Amount due as large figures (24 px display) in `--note-bg` tiles, then "What to do", then From/About as a quiet `dl` (14 px, one line each). Grid `repeat(2, minmax(0,1fr))`, never 3. (2) FlagHint -> `<details><summary>Read photos on this device instead</summary>` with the flag inside. (3) Show the wordmark in the header here: use class `shell shell-letter` instead of `shell-home-page` at App.tsx:50 so `.shell-home` is visible; replace the pill back button with the header wordmark link + a quiet "‹ Home" link styled like `.ws-home`. (4) After a result, add a second action next to "Read another letter": "Copy the steps".
- impact: med   effort: M   demo-visible: yes
- risk/law: consent before cloud stays exactly as is; source chip stays first in the result; "An AI read this from a photo..." line stays. LetterView.test.tsx / App.letter.test.tsx testids (`letter-deadline`, `letter-amount`, `letter-flag-hint`, ...) keep.

### WF-19 Add landmarks and a skip link; 25-29 tab stops precede the first field
- surface: both   area: Workspace a11y   files: apps/web/src/ui/Workspace.tsx:294-338 (`.ws-main` is a `div`, no `<main>`), :349-358; apps/web/src/ui/Wayfill.tsx:1000-1020 (stepper buttons)
- evidence: Keyboard walk from page load on Fill a form (`kb.json.tab.wayfill`): 1 brand link, 5 page links, 3 view tabs, Download, (invisible) Link account, language, checkbox, Reset, theme, Home, Original, then every stepper button (7-11), then "What does this mean?" - the first form input is tab stop 25-30. There is no skip link and no `main` landmark (landmarks found: aside, 2 nav, header, sections). The vertical tablist exposes each tab as a separate tab stop (no roving tabindex, arrow keys not handled). Focus rings themselves are good (3 px, visible on every stop in both themes).
- fix: (1) First child of `.workspace`: `<a class="skip" href="#panel">Skip to the page</a>` (visually hidden until focused); give `#panel` `tabIndex={-1}`. (2) `.ws-main` -> `<main>`. (3) Tablist roving tabindex: selected tab `tabIndex=0`, others `-1`, Up/Down/Home/End move and select. (4) Stepper: `<ol>` buttons get roving tabindex too (one stop), or `tabIndex=-1` except current. (5) After Next, focus already lands on the first field (good) - keep. Target: first field reachable in <= 8 tabs, or 1 with the skip link.
- impact: med   effort: S   demo-visible: no
- risk/law: none. workbench.test.tsx has tab/keyboard assertions (keys 1-4) - unaffected.

### WF-20 Replace ad-hoc tints, borders and radii with named surface tokens
- surface: both   area: all   files: apps/web/src/ui/styles.css (25 distinct `color-mix()` expressions: `--line` at 30/35/40/45/50/55/75%, `--fg` at 6/7/8/9/10/11/18/20/45%; borders 1px/1.5px/2px/4px/6px; radius literals .3/.35/.4/.5/.55/.6/.65/.75/1 rem + `calc(var(--radius)*.6|.7)`); apps/web/src/brand/brand.css (radius .4/.45/.6/1/1.1/1.25/1.4/1.75 rem, 8 offset-shadow variants .2-.7rem)
- evidence: Hairlines on one screen use four different strengths (header 45%, toolbar 30%, card 55%, remember-row 35%) - visible as uneven greys in `S/demo-form-wayfill.desk.light.png`. Home cards carry 5 different offset shadows (.35/.4/.5/.6/.7 rem; butter, pink, line-grey) so the paste card (butter), the hero (pink) and the demo cards (grey, pink on hover) each look like a different component family (`S/home.desk.light.full.png`).
- fix: Tokens in `:root` (derived from roles, so the extension's derived themes still work): `--hairline: color-mix(in srgb, var(--line) 40%, var(--bg))`, `--line-strong: var(--line)`, `--surface-hover: color-mix(in srgb, var(--fg) 6%, var(--bg))`, `--surface-active: color-mix(in srgb, var(--fg) 11%, var(--bg))`, `--radius-sm: 6px` (tags, kbd, source links), `--radius-md: 10px` (buttons, inputs, segmented, nav items), `--radius: 14px` (cards, notices use `--radius-md`), `--radius-pill: 999px` (chips, theme switch). Borders: 1px hairline (structure), 1.5px (controls, chips), 2px only on `.card-print` (Home). One offset shadow: `--print-shadow: .5rem .5rem 0` in butter for input cards, pink reserved for the hero. Replace all literals; extend `check-tokens.mjs` to flag `border-radius` and `color-mix` literals outside the token block.
- impact: med   effort: M   demo-visible: yes (subtle but global)
- risk/law: contrast floors unchanged (tints are still mixes of roles). theme tests unaffected.

### WF-21 Adopt a 4-px spacing scale; fix the visible misalignments
- surface: both   area: all   files: apps/web/src/ui/styles.css (60 distinct padding values, 47 margin values, 26 gap values: .1/.15/.2/.25/.3/.35/.4/.45/.5/.55/.6/.65/.7/.75/.8/.85/.9/1/1.1/1.15/1.2/1.25/1.4/1.5/1.75 rem), apps/web/src/brand/brand.css (24 paddings)
- evidence: Concrete results of the missing scale: sidebar section gutters differ (nav items inset 10 px, model card 12 px, settings 12 px, section headings 17 px); the Account row floats with 40 px empty space below it in light (WF-1) and 14 px above; "Forget my answers" wraps to its own line with a 2.9-line-height gap (`S/demo-form-wayfill.desk.light.png` bottom); the Home paste card shows a 44 px blank band between the textarea and the note (`S/flow-home-url-note.desk.light.png`); toolbar content starts at x=272 while card content starts at 276 (`.ws-toolbar` 1.5rem vs `.ws-content` 1.75rem).
- fix: `--space-1: .25rem; --space-2: .5rem; --space-3: .75rem; --space-4: 1rem; --space-6: 1.5rem; --space-8: 2rem; --space-12: 3rem`. Rules: control inner padding x = space-3, card padding = space-4 (compact) / space-6 (wide), stack gap inside cards = space-3, between cards = space-4, page gutter = space-6 on wide and space-4 on compact for header, toolbar AND content (same x). Sidebar: one inset (space-3) for every block. Paste card: remove the stray bottom margin on the textarea / top margin on `.notice` so the note sits space-3 under the field.
- impact: med   effort: M   demo-visible: yes
- risk/law: none.

### WF-22 Stop repeating the chip colours as decoration; reserve green/pink/blue for "where it ran"
- surface: both   area: colour use   files: apps/web/src/ui/styles.css:358-363 (stepper done dot and answered value use `--chip-device`), :271-279 (legend), apps/web/src/ui/theme/brand.ts:44-46
- evidence: `--chip-device` green means "ran on this device" on a chip, but the stepper uses the same green for "answered" ticks and the answered value text ("Olena, Kovalenko", `S/flow-wayfill-step3.desk.light.png`), while the result chip on that very screen is pink "In the cloud". So green = device in the corner and green = done in the list. Pink is at once the cloud chip, the focus ring, the active-nav drip, the notice background (`--note-bg`) and the located-field outline in the original.
- fix: Stepper done state: `--fg` filled dot with a `--bg` tick; answered value in `--muted` (14 px). Keep chip inks only on `.chip-*` and the (collapsed) legend. `--note-bg` in light: move from pink `#FFE4F1` to a neutral paper tint (`color-mix(in srgb, var(--fg) 6%, var(--bg))`) so pink reads as accent/focus only; the guide notice keeps its 4px bar.
- impact: med   effort: S   demo-visible: yes
- risk/law: supports "Say where it ran" (the colours mean one thing). brand.test.ts floors: `--fg` on new `--note-bg` must stay >= 4.5 (it is ~13:1).

### WF-23 Guide notice: one line, details on demand
- surface: both   area: Fill a form with a library guide   files: apps/web/src/ui/Wayfill.tsx:951-969; apps/web/src/ui/styles.css:403-410
- evidence: `#/demo/guide/wayfill` (`S/demo-guide-wayfill.desk.light.png`): a full-width pink block of 4 lines / 76 words sits between the toolbar and the step ("Application for a residents' parking card (a made-up example form) (Žádost o ...)", "An example guide for Distill's made-up demo form. No office issues this form, so no official instructions were checked.", 2 bullets), pushing the step card down 122 px; the toolbar already has an "Example guide" chip and the card has its own pink quote + pink "Example" chip. 422 words in view.
- fix: Collapse to `<details class="notice wf-guide">` with a one-line summary: "From the guide library: Application for a residents' parking card - example guide, not checked against official instructions." Body = current paragraphs + notes. Open by default only for `draft` guides and when `fromGuide.changed > 0` (those are warnings). Max width = the grid width (57rem), not full bleed.
- impact: med   effort: S   demo-visible: yes (this is one of the 4 demo cards)
- risk/law: "Only a named person reviews a guide": the reviewed/draft/demo status must stay visible without opening - it is in the chip and the summary line. guides.test.tsx asserts `guide-source`, `guide-notes`, `guide-instructions` - still in DOM.

### WF-24 Add the missing sidebar icon and trim the Pages list
- surface: web   area: sidebar Pages   files: apps/web/src/App.tsx:72-79 (`ICON` has form, article, pricing, pasted, pdf, paste - no `guide`), :86-113; apps/web/src/sources.ts:4-9
- evidence: "A form with a ready guide" renders with an empty 18 px icon slot, so its label is the only one that looks indented without a glyph (`S/demo-form-wayfill.desk.light.png`). "Paste a page or open a PDF" wraps to two lines at 248 px. The list always shows all 4 examples even when the person pasted their own page (5-6 links).
- fix: Add `guide: <path d="M6 3h9l4 4v14H6zM9 9h6M9 13h6M9.5 17.5l1.5 1.5 3-3" />` (sheet with a tick). Rename the ghost link "Open another page". When `pasted` or `opened` exists, group the demos under a collapsed `<details><summary>Examples</summary>`.
- impact: low   effort: S   demo-visible: yes
- risk/law: none.

### WF-25 Source chip: make the reason reachable by touch and keyboard users without a hover
- surface: both   area: SourceChip   files: apps/web/src/ui/chips.tsx:18-27; apps/web/src/ui/styles.css:98-102
- evidence: The chip is a `span tabIndex=0` with a CSS tooltip on `:hover`/`:focus`; no role, so a screen reader announces a focusable generic; on a phone the reason ("Runs on this device when it can ... 2.1 s") needs a tap-to-focus that is not signposted. On the explanation notice the chip sits mid-sentence (`S/flow-wayfill-step1-filled.phone.light.png`).
- fix: Render as `<button type="button" class="chip chip-..." aria-expanded aria-describedby>`; toggle the tip on click/Enter/Escape as well as hover/focus; keep `data-testid="source-chip"`, `title` and `aria-label`. Inline chips (inside sentences) use a compact variant: mark + 12 px label, no border, placed at the end of the paragraph.
- impact: low   effort: S   demo-visible: partly
- risk/law: "Say where it ran": label text unchanged, always visible.

### WF-26 Pasted text: name it, and treat a pasted letter like a letter
- surface: web   area: Home paste -> Read   files: apps/web/src/sources.ts:39-42 (`name: "Pasted page"`), apps/web/src/ui/dom.ts (`textToHtml` title "Pasted text"), apps/web/src/Home.tsx:101
- evidence: Pasting the Czech tax letter gives h1 "Pasted page", tag "[UND]", "3 blocks read", article title "Pasted text" and a plain translation (`S/flow-paste-focus.desk.light.png`). The same letter as a photo gives a summary, deadline 15. 12. 2026, amount 2 450 Kč and "What to do" (`S/flow-letter-4-result.desk.light.png`). Home invites "Paste ... a letter" but the paste path never extracts the deadline or action.
- fix: Minimum (S): title = first 6 words of the pasted text; hide the UND tag (WF-10); label on Home drops "or a letter" unless the richer path exists. Better (M): in Read, when the page has no form and <= 12 blocks, add a quiet button "What do I have to do?" that opens New layout (Recast already produces deadline/steps/key-facts kinds) - no new AI task needed.
- impact: low   effort: S (M for the button)   demo-visible: yes if the presenter pastes a letter
- risk/law: pasted text is page content, not a `values`-class task - routing unchanged.

### WF-27 Loading and empty states: one status line, in the content, not in the toolbar corner
- surface: both   area: Read / New layout / Fill a form waits; App page-open   files: apps/web/src/ui/FocusView.tsx:163, apps/web/src/ui/Recast.tsx:186-195, apps/web/src/ui/Wayfill.tsx:694-700, apps/web/src/App.tsx:148-154, apps/web/src/ui/Workspace.tsx:408-413
- evidence: While simplifying, the status "Making this easier to read..." is 14 px muted text at the far right of the toolbar, 800 px from the skeleton it describes (`S/focus-loading.desk.light.png`); the skeleton itself is good. Fill a form took 10-15 s in the cloud with "Reading the form and making the steps..." in the toolbar only. The page-open state is an unstyled "Opening the page..." paragraph with a pill "← Home" in a different shell (App.tsx:152). No state shows elapsed time or that the cloud is being used until the chip appears afterwards.
- fix: Put the status line directly above the skeleton, left-aligned, 15 px, with the place it is running as soon as it is known ("Making this easier to read - in the cloud...") and keep `role="status"`. After 6 s append "Still working...". Use `PageSkeleton` inside the workspace frame for the page-open state too (render `Workspace` chrome with a null page instead of the bare `<main className="work">`).
- impact: low   effort: S   demo-visible: yes (every AI view starts with it)
- risk/law: saying the place early supports "Say where it ran"; only claim it when the router has decided (do not guess).

### WF-28 Small-target and small-text clean-up
- surface: both   area: misc controls   files: apps/web/src/ui/styles.css:152, :290, :416 (checkboxes 1.1rem = 17.6 px), :261 (kbd .72rem), :311 (`.ws-tag` .72rem), :380 (`.field-tools` .84rem with nested `small`), wayfillWords.tsx:128 (`summary` 22 px tall); apps/web/src/Home.tsx:183 (privacy link 22 px tall on phone)
- evidence: Targets under 24 px: sidebar and "Remember" checkboxes 18x18 (their labels are clickable, so they pass WCAG 2.5.8 by the label, but the box itself is small on touch), `summary` "My form words (0)" 22 px tall, "Privacy policy" link 102x22 on phone (metrics `small`). Text under 12 px: 11.2 px field notes, 11.5 px kbd/tag, 11.7 px save caption.
- fix: Checkboxes 1.25rem with the label row `min-height: 2.25rem`; `summary { min-height: 2rem; display: flex; align-items: center }`; footer links `display: inline-block; padding: .35rem 0`. Text floor 12 px via WF-7.
- impact: low   effort: S   demo-visible: no
- risk/law: none.

### WF-29 Dark theme: separate the sidebar from the work area and calm the hero
- surface: web   area: dark mode   files: apps/web/src/brand/shell.ts (`SIDE`: `--side-ground: var(--ink-aubergine)` in both states), apps/web/src/ui/theme/brand.ts:53-55 (`--bg` night #26112F, `--card` aubergine #371C46), apps/web/src/brand/brand.css:84-87
- evidence: In dark the sidebar (#371C46) and the step card (#371C46) are the same colour and the model card flips to the night ground, so the three regions read as one purple field with thin borders (`S/demo-form-wayfill.desk.dark.png`). On Home the hero stays a full paper-white 1234x694 image on the night ground - the brightest thing on the screen by far (`S/home.desk.dark.png`).
- fix: Dark `--side-ground`: one step deeper than `--bg` (e.g. `color-mix(in srgb, var(--ink-aubergine) 55%, black)` ≈ #1E0F26) so the order is sidebar < page < card. Hero in dark: `filter: brightness(.88) saturate(.95)` on `.hero-scene` plus the WF-3 size cut.
- impact: low   effort: S   demo-visible: only if recorded in dark
- risk/law: theme.test.ts / brand.test.ts contrast floors for `--side-*` must be re-run (`--side-muted` on the new ground rises, so it passes).

## Design system proposal

Grounded in what exists: roles in `apps/web/src/ui/theme/roles.ts` (14 colour roles + `--font-body`, `--font-display`, `--radius`),
brand binding in `apps/web/src/ui/theme/brand.ts`, shell tokens in `apps/web/src/brand/shell.ts`, motion tokens at the top of
`apps/web/src/ui/styles.css:11-28` (this part is already a proper vocabulary - copy its pattern). Add the following as plain
custom properties in the same `:root` block of `styles.css` (not roles: they are theme-independent or derived from roles), and
extend `scripts/check-tokens.mjs` to reject literals for these properties elsewhere.

**Type** (workspace root stays 16 px via `html:has(.workspace)`; Home/letter should drop the 112.5% root at styles.css:38 and use
the same tokens with one step up for body)

| token | value | use |
|---|---|---|
| `--text-xs` | .75rem / 12px, 600-700, +.04em | eyebrow labels (PAGES, SUMMARY), lang tag, kbd |
| `--text-sm` | .875rem / 14px | hints, meta, chips, small buttons, table cells, captions |
| `--text-md` | .9375rem / 15px | UI body, labels, nav, buttons, toolbar |
| `--text-lg` | 1.0625rem / 17px, lh 1.6 | reading text, step explanation, letter summary |
| `--text-xl` | 1.25rem / 20px display | card/section titles, reading subheads, facts values |
| `--text-2xl` | 1.5rem / 24px display | step question, page title, letter figures |
| `--text-3xl` | 2rem / 32px display | Home section titles, "Your letter" |
| `--text-display` | clamp(2rem, 3.6vw, 3rem) | Home tagline only |

Weights: 400 body, 600 UI emphasis and buttons, 700 only for display font and source chips. Drop 500 and 800 (3 + 1 uses).
Fonts unchanged (Atkinson Hyperlegible Next body, Fredoka display). Display font only at `--text-xl` and above.

**Spacing**: `--space-1 .25rem, -2 .5rem, -3 .75rem, -4 1rem, -6 1.5rem, -8 2rem, -12 3rem`. Page gutter `--space-6` wide /
`--space-4` compact, identical for `.ws-head`, `.ws-toolbar`, `.ws-content` (today 1.5 / 1.5 / 1.75rem).

**Colour**: keep the 14 roles. Add derived surfaces: `--hairline` (line 40% in bg), `--line-strong` (= `--line`),
`--surface-hover` (fg 6% in bg), `--surface-active` (fg 11% in bg), `--skeleton` (fg 9% in bg), `--scrim` (fg 45% transparent).
These replace the 25 `color-mix` literals. Semantics: `--accent` = actions; `--focus` (pink) = focus ring, located-source
highlight and the single active-nav drip; `--chip-device|cloud|agent` = only on source chips and the legend (WF-22);
`--warn-*` = problems; `--note-bg` = neutral info surface (move off pink in light).

**Radius**: `--radius-sm 6px` (tags, kbd, source links), `--radius-md 10px` (buttons, inputs, segmented controls, nav rows,
notices), `--radius 14px` (cards, panels - existing role), `--radius-pill 999px` (chips, Home theme switch), 50% (dots).
Home print cards may use `--radius-lg 22px`. Everything else (.3/.35/.4/.45/.5/.55/.6/.65/.75/1/1.1/1.25/1.4/1.75rem,
`calc(var(--radius)*.6|.7)`) maps to the nearest of these.

**Borders and elevation**: 1px `--hairline` for structure (header, toolbar, table rows, workspace cards); 1.5px `--line-strong`
for controls and chips; 2px only on `.card-print` (Home/letter). Workspace: no shadows (already true) except the drawer.
Home: one offset shadow `--print-shadow: .5rem .5rem 0 var(--ink-butter)` for input cards and `.7rem .7rem 0 var(--ink-pink)`
for the hero only; demo cards get the hairline shadow at rest and butter on hover (not pink).

**Buttons** (one definition, no `.workspace` overrides): `.btn` secondary (1.5px border, md radius, 600, height 36px, padding
0 `--space-3`); `.btn-primary` (accent fill); `.btn-quiet` (no border, no underline, muted -> fg; for Skip, Forget, Edit, Rebuild,
What does this mean); sizes `.btn-sm` 32px / default 36px / `.btn-lg` 44px (Home, letter consent). Links that navigate are `<a>`
and underlined; buttons are never underlined. One back affordance: "‹ Home" quiet link (retire the pill at brand.css:76-80 and :191-194).

**Chips**: `.chip` 24px tall, 1.5px border, `--text-sm`, 700. Variants: `chip-on_device` (round mark), `chip-in_cloud` (diamond),
`chip-agent` (square, square corners) - unchanged semantics, law-required; `chip-neutral` (No AI used, guide kinds: solid /
dashed draft / dotted demo borders kept); `.tag` (the language tag, `--text-xs`, radius-sm). `chip-inline` compact variant for
chips inside sentences.

**Segmented control**: one `.seg` (already shared by Reading level and Original) also used for the theme switch in the sidebar
(retire the second skin at brand.css:63-69).

**Notices**: `.notice` (info: `--note-bg`, 4px `--accent` bar, md radius, `--text-sm`), `.notice-warn`, and `.note-inline`
(muted `--text-sm` line, no box) for everything that is currently a `.muted.wf-saved` paragraph or a `small.muted`.

**Cards**: `.card` (workspace: 1px hairline, `--radius`, padding `--space-4`/`--space-6`, no shadow) and `.card-print` (Home/letter:
2px, offset shadow). Step card, layout nodes, agent proposals and the letter panel all use these two.

## Screenshots

All under `S/` = `<scratch>/ui-scan/web-fable\`.
Route sweeps exist as `<name>.<desk|phone>.<light|dark>.png` (+ `.full.png` for light) for: `home`, `demo-form-wayfill`,
`demo-guide-wayfill`, `demo-article-focus`, `demo-pricing-recast`, `demo-form-focus`, `demo-article-recast`, `demo-article-handrail`.
Note: some phone sweep shots show the "AI is busy" state because parallel scans hit HTTP 429 - used as error-state evidence.

- `S/home.desk.light.png` - Home first screen at 1280x900: illustration only, no task control (WF-3).
- `S/home.desk.light.full.png` - whole Home: 7 cards, three "Or ..." headings (WF-4, WF-20).
- `S/home.phone.light.full.png` - Home on phone, 3.7 screens; hero is small here.
- `S/home.desk.dark.png` - dark Home, paper-white hero on night ground (WF-29).
- `S/wide-home.1920.png` - 1920x1080: paste box still cut at the fold (WF-3).
- `S/flow-home-url-note.desk.light.png` - URL-paste note; blank band in the paste card (WF-21).
- `S/demo-form-wayfill.desk.light.png` - Fill a form step 1: 330 words, 19 buttons; empty Account gap; no icon on the guide page link (WF-1, WF-6, WF-9, WF-24).
- `S/demo-form-wayfill.desk.dark.png` - same in dark; the Link button is visible here (WF-1, WF-29).
- `S/flow-wayfill-step1-filled.desk.light.png` - explanation panel pushes the left input down (WF-15).
- `S/flow-wayfill-step3.desk.light.png` - long foreign label row, green "answered" values vs pink cloud chip (WF-6, WF-22).
- `S/flow-wayfill-step1-top.phone.light.png` - phone: five bars before the step card (WF-10).
- `S/flow-wayfill-done.desk.light.png`, `S/flow-wayfill-done.phone.light.png` - 11-row finish table, "All steps done" with a required field empty (WF-11).
- `S/flow-original-full.desk.light.png` - original form with filled fields outlined ("Full"/"Back to Distill").
- `S/flow-drawer.phone.light.png` - phone drawer: pages, model card, settings, theme.
- `S/demo-guide-wayfill.desk.light.png` - guide notice of 76 words above the step (WF-23).
- `S/kb-wayfill-after-tabs.desk.light.png` - basic fallback steps `Fill in: "Jméno"` after a 429, 30 tabs in (WF-13, WF-19).
- `S/demo-article-focus.desk.light.png` - Read view alone: clean but no before/after (WF-5).
- `S/wide-focus.1920.png` - original beside Read at 1920: the strongest frame for the demo (WF-5).
- `S/wide-wayfill.1440.png` - form beside the step with the current fields ringed (WF-5).
- `S/focus-loading.desk.light.png` - skeleton with the status text far right in the toolbar (WF-27).
- `S/demo-form-focus.desk.light.png` - Read on a form page: slash-separated field list (WF-16).
- `S/flow-paste-focus.desk.light.png` - pasted letter: "Pasted page", "UND", "Pasted text" (WF-10, WF-26).
- `S/demo-pricing-recast.desk.light.full.png`, `S/demo-article-recast.desk.light.png` - New layout: half-width summary, source pills (WF-17).
- `S/demo-pricing-recast.phone.light.full.png` - New layout on phone, 2.4 screens.
- `S/demo-article-recast.phone.light.png` - two stacked "AI is busy" notices (WF-14).
- `S/demo-article-handrail.desk.light.png` - blank panel on `#/demo/article/handrail` (WF-12).
- `S/handrail-fake.desk.light.png` - Agent view with `?handrail=fake` at 1280x720; uses the print-shadow card style inside the workspace (WF-8).
- `S/short-720-wayfill.png` - 1280x720: sidebar content overflows, settings and theme below the fold (WF-9).
- `S/flow-letter-1-state.desk.light.png` - letter "download" phase with the black icon blob (WF-2).
- `S/flow-letter-2-consent.desk.light.png` - cloud consent with the chrome://flags line (WF-18).
- `S/flow-letter-3-reading.desk.light.png` - letter reading state.
- `S/flow-letter-4-result.desk.light.png` - letter result: orphan "Amount due", actions low on the page (WF-18).
- `S/flow-letter-*.phone.light.png`, `S/flow-*.dark.png` - the same flows on phone and in dark.
