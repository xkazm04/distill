# Distill extension UI/UX scan (EO), 2026-11-29

Scope: caption strip (`apps/extension/src/caption/frame/*`), on-page notes (`src/caption/marks.ts`, `explain.ts`,
`links.ts`), side panel (`src/sidepanel/*` + the shared `@distill/web/ui` Workspace), proof page (`src/proof/*`).
Method: the built `dist-e2e` (current with HEAD 3a67abc) in Playwright Chromium, demo pages served on 127.0.0.1:5203,
the e2e build's stand-in model (`distill:e2e:fakeAi`) for AI states. 1280x900 and 390x844, light and dark, plus a
keyboard pass. Capture script: `...\scratchpad\ui-scan\ext-opus-tools\capture.mjs`; raw numbers:
`...\ext-opus-tools\metrics-*.json`. 202 screenshots in `...\scratchpad\ui-scan\ext-opus\`. The repo was not touched.
"[GIST]", "[EN]", "[ASK]" prefixes in screenshots are the stand-in model's markers, not findings.

## Verdict

1. **Everything Distill can do is always on screen at once.** More is 5 tabs over 20 section components; a tab shows up
   to 235 words and 22 buttons (Check), and sections render even when they have nothing (empty states, errors for
   features the page does not need, a 1-step tour, the same address listed twice).
2. **Every section explains itself.** 35 `<Note>` lines plus a 6-sample mark legend: provenance and privacy copy
   ("Found by patterns on this device, no AI...", "Kept on this device only...") outweighs the content it describes.
3. **Four visual languages, no shared scale.** The strip (Fredoka/Atkinson, 5 px sizes, 8 radii none matching the brand's
   14 px), the on-page notes (system-ui, Canvas/ButtonFace), the side panel (rem, follows the PAGE's look by default) and
   dark mode (saturated aubergine slab on a white page, black notes, light panel). Nothing reads as one product.

## Findings

### EO-1 Collapse More from 5 tabs/20 sections into 3 task tabs and hide sections with nothing to show
- surface: extension   area: caption More   files: apps/extension/src/caption/frame/main.tsx:211-250, parts.ts:218-229, More.tsx:137-147, kit.tsx (Empty rule in API comment, line ~27)
- evidence: More has 5 tabs (This page, Do, Check, Settings, What was removed) holding 20 section components (main.tsx:218-249). Measured per tab at 1280: Check 235 words/22 buttons (claims page), Do 184 words/16 buttons (hlaseni), Do 151 words/17 buttons (autoservis), Settings 98 words/6 headings/19 controls, Removed 68 words/18 buttons. With no AI, the article opens More on "This page" holding only two empty states ("Asking is off: this copy of Distill has no AI set up...", "No date on this page.") and shows a Check tab whose whole content is "Finding the claims worth checking needs an AI model, and none can run here." The kit's own rule says "A section with nothing to say renders null" (kit.tsx API comment) but Byline.tsx:76 and Ask.tsx:113 render Empty/Note anyway. Screens: ext-opus/03-article-more-light-desk.png, 03-article-more-check-light-desk.png, 06-claims-more-check-light-desk.png.
- fix: (a) Three tabs: **Page** (gist, ask, product, video, byline, claims+checks), **Do** (actions, contact, form, tours), **Settings** (all switches + What was removed + Distill links). Claims move into Page as a "Claims to check (6)" subsection under the gist; "What was removed" becomes the last Settings group (the "6 removed" chip still deep-links to it). (b) Enforce the kit rule: Byline returns null when undated; Ask returns null when `blocker === "no-ai"` (the model line in the More footer, EO-9, already says AI is off); ClaimsSection returns null when no model can run; a part with no rendered section gets no tab (More.tsx already measures `childElementCount`). Target: no tab shows more than 120 words or 12 buttons at first open.
- impact: high   effort: M   demo-visible: yes
- risk/law: "say where it ran" and model state must stay visible: keep them in the row chip and the More footer (EO-9). e2e specs that call `showPart`/`chooseTab` by part name (caption.ts:233-271) need the new mapping; parts.test.ts.

### EO-2 Cut the per-section explanation lines to one shared provenance line
- surface: extension   area: every More section   files: apps/extension/src/caption/frame/Actions.tsx:74, Tours.tsx:191, Claims.tsx:171,183, Gist.tsx:106-109, Ask.tsx:143-156, Consent.tsx:129-130, Dark.tsx:78-80, Remember.tsx:167-172, Terms.tsx:124-131, Comfort.tsx:31, FormCheck.tsx, Removed.tsx:38
- evidence: 35 `<Note>` usages in caption/frame. Examples visible together on one tab: "Found by patterns on this device, no AI. Highlighted on the page." + "Step through what Distill found on this page, one thing at a time. Nothing new is read and no AI runs." (06-claims-more-do / 03-article-more-do-light-desk.png); Cookie banners shows 2 notes (45 words) under 2 switches (17-autoservis-more-settings-end-light-desk.png); Ask idle shows "Answers come only from this page's text, on this device. Your question is never sent to the cloud." under the input. "In a part Distill hid. Show me opens the original there." / "In a part Distill hid. Original shows it." repeats 4 times on one hlaseni Do tab (11-hlaseni-more-light-desk.png).
- fix: One rule: a section shows a note only for something the person must act on or would be surprised by. Remove: Actions "Found by patterns...", Tours intro, Gist "Written on this device. Each point comes from...", Ask footnote (keep it as the input's placeholder: "Ask this page - answered on this device"), Consent "Kept on this device only. Distill never presses Accept." (move to the switch `title`), Dark "Turns on by itself..." (title), Remember "Chrome will ask..." (title). Replace the per-row "In a part Distill hid..." sub-line with a small "hidden" icon/label in the kind column (`k-kind`), with the long text in its `title`. Add one muted line in the More footer: "Everything here ran on this device unless a chip says In the cloud." Target: <= 1 note per tab.
- impact: high   effort: S   demo-visible: yes
- risk/law: "values never leave the device" copy is a reassurance, not a law element; the source chips (law) stay. caption-ask.spec.ts asserts "Your question is never sent to the cloud" (line ~60): move the assertion to the placeholder.

### EO-3 Show the page's marks legend once, behind a "What do the marks mean?" disclosure
- surface: extension   area: Check and Do headers   files: apps/extension/src/caption/frame/MarksKey.tsx, kit.css:134-139 (.marks-key), Claims.tsx, Actions.tsx
- evidence: the legend line "On the page: text a claim to check / text supported / text disputed / text mixed / text nothing found / text Show me, a tour's step" sits between the heading and the list (6 samples, 2 wrapped lines at 390 px, 3 lines on phone pushing the first claim below the fold: 06-claims-more-check-light-phone.png shows only one claim line). A second legend repeats on Do.
- fix: Render MarksKey inside a `<details>` with summary "What the marks mean" (13 px, muted) at the end of the tab, closed by default; show only the samples that occur on this page (supported/disputed etc. only after a check ran).
- impact: med   effort: S   demo-visible: yes
- risk/law: none (r5-07 axe/contrast tests on the samples still apply).

### EO-4 Stop decorating the page by default; mark claims only while Check is open
- surface: extension   area: page marks   files: apps/extension/src/caption/marks.ts, claims.ts, terms.ts, actions.ts (page side)
- evidence: on the claims article 6 of 8 paragraphs carry a dotted underline at first sight, before the person asked for anything (05-claims-first-light-desk.png); on the translated Czech article 9 of ~12 blocks are underlined, the deadline is highlighted yellow and dates get grey glosses "(from 1 March)" (13-translate-done-light-desk.png). The glosses arrive ~1.5 s after the translation: the h1 grows from 1 to 2 lines ("[EN] Nové autobusové linky od 1. března (from 1 March)"), a visible layout jump (compare 13-translate-working-light-desk.png). After a real translation the date is already English, so the gloss repeats it.
- fix: Claim underlines off until Check is opened or a claim chip is pressed (then on for the visit); action highlights stay (they are the page's asks) but use a 2 px underline in `--k-quiet`-ish ink instead of a yellow fill until "Show me". Terms date glosses: skip any date inside a block that Translate changed (`data-distill-translated`) and never gloss inside h1-h3.
- impact: high   effort: M   demo-visible: yes
- risk/law: "original page is never lost" unaffected (Original still strips all). caption-claims/terms/marks specs assert underlines at first sight; update them.

### EO-5 Keep the first line to one sentence, one source chip and at most three controls
- surface: extension   area: caption row   files: apps/extension/src/caption/frame/main.tsx:200-280, lineParts.ts:57-75, FormCheck.tsx (FormCheckRow), Translate.tsx (TranslateRow), Plain.tsx (PlainRow)
- evidence: first sight on the translated form: 21 words, 6 buttons + a focusable chip: "Cleaned · in English", "3 removed", "On this device", "Form 1 of 6 · Next", "Keep Czech", "Plain", "More", "Original" (09-form-translated-light-desk.png). Translated article: 20 words, 7 buttons, 4 chips (13-translate-done). Explain page: "Cleaned · in English · 7 removed · 2 claims · 2 to do · On this device · Keep Czech · Plain · More · Original" (16-explain-shown-light-desk.png). Count chips duplicate the tab counts in More.
- fix: Row = mark, sentence, ONE count chip (the most useful: to-do > claims > removed; the rest fold into "+n" which opens More), source chip, then at most 3 buttons: the contextual primary (Form next OR Keep Czech, never both; Form next wins on forms), More, Original. Plain moves into More > Page as a "Plain words" switch at the top (on a phone it already lives in the sheet). Target: <= 12 words and <= 4 tab stops in the row at 1280.
- impact: high   effort: M   demo-visible: yes
- risk/law: Original must stay in the row (law). caption-translate.spec.ts:55 asserts 4 row buttons incl. Plain; caption-plain spec.

### EO-6 Make the phone sheet show content: fold the sheet chrome into one 44 px bar
- surface: extension   area: phone bottom sheet   files: apps/extension/src/caption/frame/more.css:303-331, More.tsx:86-99,188-190, caption.css:58-74
- evidence: at 390x844 with More half open, Distill covers 422 px (50%) but the scrollable content gets ~150 px (18% of the screen): sheet bar 44 px ("Full screen", grip, "Close") + moved row actions ~66 px ("1 of 6 · Next", "Keep Czech", "Plain") + tab row 50 px + the two-row strip footer ~110 px (sentence/chips row, then More and Original at 44 px each half width). One claim line is visible (06-claims-more-check-light-phone.png, 10-form-more-light-phone.png, 03-article-more-settings-dark-phone.png). The closed strip is already 2 rows, 110 px (13%).
- fix: (a) Sheet bar: grip only (drag/press toggles size; Esc/Close via a 44 px "X" icon button at right; drop the "Full screen"/"Half" text button). (b) While the sheet is open, hide the strip's own row (the sheet has Close and the tabs; Original moves into the sheet bar as a text button) so the footer gives back 110 px. (c) Row actions in the sheet become one horizontally scrolling chip row (36 px). (d) Open the sheet at 0.62 instead of 0.5. Target: >= 55% of the sheet height is content.
- impact: high   effort: M   demo-visible: yes (if the phone layout is shown)
- risk/law: "one control always returns to the original": keep Original reachable inside the sheet. caption-layout/parts specs measure the sheet (r5-08).

### EO-7 Move focus into More when it opens and keep Tab inside the strip
- surface: extension   area: keyboard   files: apps/extension/src/caption/frame/main.tsx:276-277, More.tsx:185-212
- evidence: keyboard pass on the claims page: focus More, Enter, then Tab x14 gives: Original -> (focus leaves the frame to the page) -> (page) -> tab "What was removed" -> Show x6 ... (metrics key `keys-light-desk`). More is rendered above the row in DOM but focus stays on the More button, so the next Tab leaves the strip and a keyboard user must cross the whole host page to reach the panel they just opened. Esc closes More correctly.
- fix: On open, focus the selected tab (`tabs.current[active]?.focus()` in a layout effect keyed on mount); on close return focus to More (already done in closeMore). Make the row the last focusable group by giving the More section `order` visually but placing it after the row in DOM (`flex-direction: column-reverse` on `.cap-in`), so Tab from More goes into the tabs. Remove `tabIndex={0}` from the source chip (main.tsx:272) and expose its title through `aria-describedby` on the status instead: it is a tab stop that does nothing.
- impact: high   effort: S   demo-visible: no (yes if the demo shows keyboard)
- risk/law: none; caption-keyboard.spec.ts and caption-a11y.spec.ts cover order.

### EO-8 Keep the Explain offer and note clear of the strip on a phone
- surface: extension   area: Explain (on-page note)   files: apps/extension/src/caption/explain.ts:149-178
- evidence: at 390x844 the "Explain" button for a selection in the third paragraph is drawn at y~720, under the 110 px strip; Playwright reports "<distill-caption> intercepts pointer events" and the click never lands (ext-opus-tools/run2.log; screenshot ext-opus/16-explain-offer-light-phone.png shows the button cut by the strip).
- fix: When placing the note, clamp `top` to `innerHeight - stripHeight - noteHeight - 8` (the strip height is known to the page side from `distill:caption:size`); if the space below the words is smaller than the note, place it above the selection. Same clamp in links.ts (link notes share BASE_NOTE_CSS).
- impact: med   effort: S   demo-visible: yes (phone)
- risk/law: none; add a phone case to caption-explain.spec.ts.

### EO-9 Put the model state where it matters, not at the bottom of "What was removed"
- surface: extension   area: Distill links / model line   files: apps/extension/src/caption/frame/Removed.tsx:43-59, main.tsx:244-249
- evidence: "This computer cannot run the AI model on the device." / "AI model on this device: ready." is the last line of the What was removed tab, beside "Open the full Distill panel" and "Close Distill on this page" (03-article-more-removed-dark-desk.png). A person who wonders why Ask/Check are off sees "Asking is off: this copy of Distill has no AI set up" in Page, a different reason worded differently from the model line in Removed.
- fix: A one-line More footer (always visible, under the tab body, 13 px muted): "AI on this device: ready | not downloaded [Download] | downloading | not available" + "Open full panel" + "Close Distill" as two quiet text buttons right-aligned. Remove DistillLinks from the Removed part. Sections that need AI and cannot run render null (EO-1), so the footer is the one place that explains it.
- impact: med   effort: S   demo-visible: yes
- risk/law: law "model state while it matters": this makes it more visible, not less. Specs reading `cap-model` inside the removed part (caption.spec.ts, caption-states.spec.ts).

### EO-10 Drop the min-height freeze so More is as tall as its content
- surface: extension   area: More body   files: apps/extension/src/caption/frame/More.tsx:166-182
- evidence: More keeps the height of the tallest part seen, so Check with one empty line sits in ~230 px of blank card, and "This page" with two empty states leaves ~80 px blank (03-article-more-check-light-desk.png, 03-article-more-light-desk.png, 17-autoservis-more-page-light-desk.png). The page under it loses that space for nothing.
- fix: Remove the tallest-part min-height. To keep the tab row from jumping under the pointer, anchor the tab row at the TOP of the strip area instead: animate height with `transition: height 160ms` (reduced motion: none), which the e2e `settled()` helper already waits for. Alternatively fix More to one height (min(45vh, 420px)) for every part.
- impact: med   effort: S   demo-visible: yes
- risk/law: none; caption-visual snapshots change.

### EO-11 Remove the duplicate address and hours between "What this page asks of you" and "Contact"
- surface: extension   area: Do part   files: apps/extension/src/caption/frame/Actions.tsx, Contact.tsx, main.tsx:225-230
- evidence: on the Czech fault form the Do tab lists "Address: Hlavní 1, 330 11 Lipová Lhota" and "Hours: Po, St 8.00 - 12.00, 13.00 - 17.00" under "What this page asks of you" AND the same two rows again under "Contact" (11-hlaseni-more-light-desk.png). 184 words, 16 buttons on that tab.
- fix: Actions keeps only deadlines, payments and things to bring; address/hours/phone/email are Contact's. In `useActions`, drop kinds that Contact also returns (`address`, `hours`, `phone`, `email`), or dedupe by normalized text before render.
- impact: med   effort: S   demo-visible: yes
- risk/law: none; caption-actions spec counts.

### EO-12 Show a tour only when it has 3 or more steps; show the step text in full
- surface: extension   area: Tours section and tour row   files: apps/extension/src/caption/frame/Tours.tsx:180-225, tours.css, caption.css:15-17
- evidence: the plain article offers "Before you go - Deadlines, what to bring and the address. 1 step." (03-article-more-do-light-desk.png): a one-step tour is the same as the Show me beside the deadline. While touring, the step text, the thing to read, is clipped to one line with an ellipsis at 1280 px: "Step 1 of 7 · Main point 1: [GIST] The city council voted on Tuesday to build a tram line along th..." (07-claims-tour-light-desk.png, approved snapshot strip-tour-light-desk-win32.png).
- fix: `ToursSection` filters tours with `steps.length < 3`. In the tour row let the step text wrap to at most 2 lines (`white-space: normal; -webkit-line-clamp: 2`) with "Step 1 of 7" as a small muted prefix, and keep Back/Next/End right-aligned. Two lines make the strip ~68 px, 7.6% of 1440x900, inside BAR.shareDesktop 8% (e2e/caption.ts:8); a 3rd line would break the bar.
- impact: med   effort: S   demo-visible: yes
- risk/law: caption-tours.spec.ts; BAR in e2e/caption.ts:8.

### EO-13 Hide the currency-rates error unless the page has a price
- surface: extension   area: Settings > Prices and dates   files: apps/extension/src/caption/frame/Terms.tsx:100-137
- evidence: on articles with no prices at all, Settings shows "No dates to write here." then an alert icon on its own line, then "The rates could not be downloaded just now: only dates are written." then "Try again" (03-article-more-settings-light-desk.png, 15-consent-settings-light-desk.png, 17-autoservis-more-settings-end-light-desk.png). The tallest column of Settings is this error; the other two columns are mostly blank beside it. Offline/ECB failure is the normal case in the demo build.
- fix: Render the Failed line only when `s.prices > 0`; when `prices === 0 && dates === 0` show only the switch (no note). Put the alert icon inline with its sentence (the `.k-failed` flex row wraps the icon alone because `.k-failed-why` has no min width; give the icon `align-self: flex-start` and the text `flex: 1 1 0`).
- impact: med   effort: S   demo-visible: yes
- risk/law: none; caption-terms.spec.ts (r3-07).

### EO-14 Give Settings a single list layout instead of a 3-column grid of uneven cards
- surface: extension   area: Settings part   files: apps/extension/src/caption/frame/more.css:298-301 (.more-part grid), caption.css:114-118 (.k-switches), Comfort/Dark/Terms/Tables/Consent/Calm/Remember.tsx
- evidence: 6-7 sections in `repeat(auto-fit, minmax(220px,1fr))`: each has a Fredoka heading AND a switch whose label repeats it ("Dark page" heading, "Dark page" switch; "Reading" heading, "Easier to read" switch). Columns differ by up to ~200 px in height, leaving blank holes (03-article-more-settings-light-desk.png). The consent outcome, the thing a person on the consent demo wants to see, is section 5 of 7 and below the fold (15-consent-settings-light-desk.png). The switch label "Reject cookies for me on 127.0.0.1:5203" wraps into 2 lines.
- fix: One column of rows (max-width 640 px): `[switch] Label ............ status note (muted, right)`; no per-section h2 (one "Settings" header is the tab). Order by relevance to the page: a section whose feature acted on this page first (cookies rejected, dark applied, prices converted), the rest after. Label the consent switch "Reject cookie banners" and show the site in the note. Move "What was removed" and the Distill footer below (EO-1/EO-9).
- impact: med   effort: M   demo-visible: yes
- risk/law: consent stays visible and on by default (law-level for the consent card? it is a product rule r3-04); caption-consent.spec.ts reads `cap-consent-note`.

### EO-15 Converge the strip on one type scale, one spacing scale and the brand radius
- surface: extension   area: kit.css / caption.css / more.css   files: apps/extension/src/caption/frame/kit.css:184-193, caption.css:6-180, more.css:264-331
- evidence: font sizes in caption CSS: 11, 13, 14, 15, 17 px literals beside `--k-fs-*` vars (15px x8, 14px x7, 13px x5 hard-coded); rendered in every More tab: 5 sizes (11/13/14/15/17) and 2 weights. Radii: 999, 9, 8, 7, 6, 5, 3, 2 px (8 values), none equal to the brand `--radius: 14px` (apps/web/src/ui/theme/brand.ts:13) the panel uses. min-height: 10 values (22, 24, 26, 28, 30, 32, 34, 36, 44, 45). gap: ~22 distinct declarations (2, 4, 5, 6, 8, 10, 12, 14, 16, 32...). `.car` is 11 px (below 12).
- fix: See "Design system proposal" below; replace every literal with the tokens; add a `check-tokens` rule (it already bans colour literals) that also bans px font-size/radius literals outside kit.css `:root`.
- impact: med   effort: M   demo-visible: yes (overall polish)
- risk/law: none; contrast.test.ts, kit.test.ts; visual snapshots change.

### EO-16 Reduce the button vocabulary to three variants and fix the blue link buttons
- surface: extension   area: buttons across the strip   files: apps/extension/src/caption/frame/caption.css:20-30,50-53,103, kit.css:228, more.css:272-280, kit.tsx (ReachLink)
- evidence: one Contact row shows three button styles side by side: "Call"/"Write" outlined with browser-default BLUE text (they are `<a class="btn">`, and only `button` gets `color: inherit`, caption.css:7), "Copy" quiet. Claims rows mix quiet "Show me" with outlined "Check" (06-claims-more-do-light-desk.png, 06-claims-more-check-light-desk.png). Clickable styles in the strip: .btn, .btn.primary, .btn.quiet, .btn.sm, .link (underlined text), .fact (pill), .more-tab, a.btn, .sheet-grip, plus a focusable .chip: 10.
- fix: `a.btn { color: inherit; }` now (1 line). Then three variants only: **primary** (filled accent; one per view at most: Next, Back to Distill), **secondary** (1 px line border; row actions that change the page: Check, Call, Write, Ask), **quiet** (no border; Show me, Copy, Show, tabs-adjacent). Replace `.link` buttons (Show everything again, Open the full Distill panel, Close Distill, Go to the next empty field) with quiet buttons. Min target 32 px desktop / 44 px phone.
- impact: med   effort: S   demo-visible: yes
- risk/law: none.

### EO-17 Make the on-page notes (Explain, link notes, marks) use Distill's tokens, not system colours
- surface: extension   area: on-page notes   files: apps/extension/src/caption/marks.ts:59-71 (NOTE_CSS), explain.ts:39, links.ts:32
- evidence: the Explain note is `Canvas`/`CanvasText`, `system-ui` 13 px, title 14 px, source 12 px at opacity .8, `ButtonFace` button (16-explain-shown-light-desk.png: white/grey Windows look; 16-explain-shown-dark-desk.png: near-black #111). The strip below it is Atkinson on white/aubergine. "On this device" in the note is plain 12 px text, not the source chip used everywhere else.
- fix: Inject the brand binding into the note's shadow root (the same `applyBinding` roles as the strip, chosen by `prefers-color-scheme`), font `var(--font-body)` 14 px, radius `--k-radius` (12 px), the source rendered as the strip's `.chip.sm`. Fonts: the page cannot load the extension font by default; declare `@font-face` with `chrome.runtime.getURL` (web_accessible_resources already serve caption assets) or accept system-ui but keep the colours/radius/chip.
- impact: med   effort: M   demo-visible: yes (Explain is a demo moment)
- risk/law: "say where it ran": the chip form makes it clearer. Page CSS isolation (`:host { all: initial }`) must stay.

### EO-18 Soften the dark strip: a neutral dark surface, aubergine as the accent only
- surface: extension   area: caption in dark mode   files: apps/web/src/ui/theme/brand.ts:45-61 (BRAND_DARK), apps/extension/src/caption/frame/main.tsx:45-53, caption.css:11
- evidence: in dark mode the strip's `--card` is aubergine #371C46 (saturated purple) and More is a ~400 px purple slab over the page, which stays white unless Dark page is on (03-article-more-removed-dark-desk.png, 06-claims-more-check-dark-desk.png, 09-form-translated-dark-desk.png). The tab underline and switches turn butter yellow; three accent colours compete (purple ground, yellow, green chip).
- fix: Add a strip-only override in caption.css: `--card: color-mix(in srgb, var(--bg) 88%, black)` (night, darker and less saturated) or a new `--surface` role ~#1E1622; keep aubergine for selected tab background and primary buttons. Hairline top border 1 px `--line` at 60% for separation from a white page.
- impact: med   effort: S   demo-visible: yes (if recorded in dark)
- risk/law: contrast.test.ts must still pass (muted on the new surface >= 4.5:1).

### EO-19 Default the side panel to the Distill look and honour dark mode
- surface: extension   area: side panel theme   files: apps/extension/src/sidepanel/look.tsx:17-35,62-68
- evidence: `useLook` defaults to `"page"`: on the article the panel turns serif with a pure-blue segmented control (18-panel-article-light-desk.png); on the form it turns Arial (18-panel-form-wizard-light-desk.png); in dark mode it stays light because a page seed overrides `prefersDark` (18-panel-article-dark-desk.png identical to light). The strip on the same tab is always the brand look, so strip and panel never match.
- fix: Default `look` to `"distill"`; keep "Match this page" as the opt-in in the Look setting. In `chooseTheme` with look "page", when `prefersDark` and the derived page theme is light, fall back to BRAND_DARK.
- impact: high   effort: S   demo-visible: yes
- risk/law: look.test.ts (`chooseTheme` branches) needs the new default.

### EO-20 Trim the side panel's repeated title and wizard meta copy
- surface: extension (shared web Workspace)   area: side panel Read / Fill   files: apps/web/src/ui (Workspace, wizard card), apps/extension/src/sidepanel/main.tsx:110-117
- evidence: panel Fill: the form title "Žádost o dětský příspěvek" appears twice in the first 250 px (header + summary), then "AI features are off in this copy of Distill..." banner, "No AI used" chip, "Step 1 of 11", then 5 explanatory lines around one input ("This is the form's own label, as written on the page. Type what the form asks for.", "label on the form", "Suggestions and checks only run on this device, and this device has no model for them...", "Fill in the required answer to continue, or skip this step.", "Your answers to this form are kept on this device until you close the tab..."): 136 visible words for one field (18-panel-form-wizard-light-desk.png). Read: title twice (header + h1), and a "Reading level" segmented control fully active while "AI is off, so this is the page text as written." (18-panel-article-light-desk.png, 185 words visible).
- fix: Coordinate with the web scan (same components). Extension-specific: show the tab title once (drop the summary repeat); disable the Reading level control (aria-disabled, muted) when AI is off and drop the explanatory line; keep the AI-off banner once per session (dismissible), the chip already says "No AI used".
- impact: med   effort: M   demo-visible: yes
- risk/law: "say where it ran" (chip stays); values-on-device copy can move to a tooltip.

### EO-21 Apply the reading measure to the column, not block by block
- surface: extension   area: Comfortable to read (page)   files: apps/extension/src/caption/comfort.ts:142-200
- evidence: with "Easier to read" on (default), paragraphs are clamped to ~520 px while the h1, the list and the blockquote keep the original 900 px width, so the cleaned article has a ragged left-hugging column with a large empty right side and a quote that sticks out 260 px past the text (02-article-first-light-desk.png vs 01-article-before-light-desk.png; 05-claims-first-light-desk.png).
- fix: When ≥ 2 blocks of the main region need a measure, set `max-width` once on their common container (the main region from Clean's main-text pick) and center it (`margin-inline: auto`), so headings, lists and quotes follow the same column. Keep per-block only for isolated blocks.
- impact: med   effort: M   demo-visible: yes (every article)
- risk/law: Original restores; caption-maintext/reflow specs and visual snapshots.

### EO-22 Explain "+n" on the phone line and give the count chips words
- surface: extension   area: first line on phone   files: apps/extension/src/caption/frame/FirstLine.tsx, lineParts.ts:95-104
- evidence: phone first line reads "Cleaned  6 removed  +1  On this device" or "In English  +3  On this device" (05-claims-first-light-phone.png, 16-explain-offer-light-phone.png): "+3" with no noun; the only explanation is a `title` tooltip, which touch screens never show.
- fix: Fold into one chip "+3 more" (or "3 more") and keep `aria-label` "3 more facts: ... Open More". Show the most useful chip (EO-5) before folding.
- impact: low   effort: S   demo-visible: yes (phone)
- risk/law: none; lineParts.test.ts.

### EO-23 Don't let the remembered More tab hijack the demo across pages of one site
- surface: extension   area: More default part   files: apps/extension/src/caption/frame/parts.ts:258-309, More.tsx:127-135
- evidence: the last tab chosen is stored per origin. All demo pages share one origin (127.0.0.1 here, the hosted app's origin in the demo), so after one click on "What was removed" every demo page opened More on Removed, not on the page's best part (20-keys-tab4-light-desk.png: claims article opened on Removed instead of Check).
- fix: Remember per origin+pathname (or only for 7 days and only when the person chose it twice), and let `preferred` win when the page has claims or to-dos the person has not seen. Simplest: key by `location.origin + location.pathname`.
- impact: med   effort: S   demo-visible: yes
- risk/law: none; parts.test.ts (`parseChoices` validates origin shape).

### EO-24 Give the Ask answer a visible container and make Ask the primary action
- surface: extension   area: Ask this page   files: apps/extension/src/caption/frame/Ask.tsx:115-160, caption.css:171-176
- evidence: the input is on `--bg` (cream) inside a white card, the Ask button is a secondary outline; the answer is a bare 15 px line followed by "Show me" and a small chip, visually equal to the gist above it (12-ask-answer-light-desk.png). At first open of "This page" the Ask box is below the 3 gist points; on the phone half sheet it is off screen.
- fix: Ask button `.btn.primary` when the input has text; input background `--card` with 1 px `--line`; the answer in a `--note-bg` box (radius 12, padding 12) with the chip top-right and Show me as a quiet button. Put Ask above the gist (it is the interactive feature; the gist is reading).
- impact: med   effort: S   demo-visible: yes
- risk/law: "say where it ran": chip stays on the answer.

### EO-25 Proof page: plain words for status and source, and no empty frame at rest
- surface: extension (developer build only)   area: proof page   files: apps/extension/src/proof/main.tsx:52-170, proof.css
- evidence: at rest, a 1168x420 empty white frame titled "The page being read" (19-proof-idle-light-desk.png); after Run, tables show raw enums ("translate", "ok", "Door left out"), the source as plain text instead of the chip, and an empty bordered "Search on Google" box; 502 words for 3 fixtures (19-proof-done-light-desk.png).
- fix: Hide the frame until a run starts; status as a chip (ok = check icon "Done", failed = "Failed"), source as the strip's `.chip` with data-src, column "Door left out" -> "Dropped by validation"; collapse each fixture to a one-line summary ("5/5 tasks · 4 on device · 1 in cloud") with details on expand.
- impact: low   effort: S   demo-visible: no (only if the owner shows it)
- risk/law: proof.spec.ts reads `data-status`, `data-src` (keep the attributes).

## Design system proposal

Grounded in what exists: theme roles `--bg --card --fg --muted --line --accent --accent-fg --focus --warn-* --note-bg
--chip-device/cloud/agent --font-body --font-display --radius` (apps/web/src/ui/theme/brand.ts:25-61), and the strip kit's
own scales on `:root` in apps/extension/src/caption/frame/kit.css:184-193 (`--k-fs-xs/sm/fs/lg`, `--k-sp-1..6`, `--k-row`).
Keep these names; make them the only values.

- **Type scale (4 steps, no literals):** `--k-fs-xs 13px` (counts, legends, the More footer) · `--k-fs-sm 14px` (notes,
  labels, chips) · `--k-fs 15px` (body, buttons, rows) · `--k-fs-lg 17px` (section headings, Fredoka 600). Drop 11 px
  (`.car` -> an SVG chevron 10 px) and 12 px (on-page note `.src`). Weights: 400 and 600 only (proof page uses 700:
  change to 600). Line-height 1.45 body, 1.3 headings.
- **Spacing scale:** keep `--k-sp-1..6 = 2, 4, 8, 12, 16, 24`; add `--k-sp-7 32` (column gap, currently a literal in
  more.css:298). Replace 5, 6, 10, 14 px gaps with 4/8/12/16. Row rhythm: row min-height `--k-row 34px` desktop, 44 px
  phone; section gap `--k-sp-5`; heading-to-content `--k-sp-2`.
- **Radius:** `--k-radius-sm 6px` (marks samples, verdict tags), `--k-radius 10px` (buttons, inputs, notes, the answer box),
  `--k-radius-lg 14px = var(--radius)` (on-page note card, the phone sheet's top corners), `999px` (chips, counts, switch).
  Retire 2/3/5/7/8/9 px.
- **Elevation:** strip: none (it is docked; top hairline `1px solid color-mix(var(--line) 50%, transparent)`). On-page note:
  `0 2px 10px color-mix(in srgb, var(--fg) 18%, transparent)`. Sheet on phone: `0 -4px 16px` same mix. No others.
- **Colour:** the theme roles only (check-tokens already enforces). Add one strip role for dark: `--surface` (light =
  `--card` #FFF; dark = a near-neutral #1F1724, not aubergine), used by `.cap` and on-page notes. Accent stays aubergine
  (light) / butter (dark) for primary buttons, selected tab underline, switch on. Pink = focus ring only.
- **Buttons (3):** `.btn.primary` filled accent, 600, at most one per view; `.btn` secondary 1 px `--line` border on
  `--surface`; `.btn.quiet` transparent, hover wash `--k-wash`. Size: 34 px tall desktop / 44 px phone, padding 4px 12px,
  radius `--k-radius`. Links styled as buttons (`a.btn`) inherit colour. Retire `.link` text-buttons and `.btn.sm`.
- **Chips (3):** `.chip[data-src]` source chip (the law chip; outline in its role colour, dot/square/diamond marker; not
  focusable); `.fact` count chip (filled `--k-wash`, opens a More part, a real button); `.k-count` inline count in tabs
  and headings (13 px, no interaction). Verdict tags stay as `.verdict` but on `--k-radius-sm`.
- **Section shape:** heading row (17 px Fredoka + optional `.k-count`), content, at most one `.note`. Empty sections
  render null; one place (More footer) says AI is off.
- **Panel alignment:** the side panel loads `@distill/web/ui/styles.css` (rem-based, `--radius 14px`). Map the kit scale
  to the same numbers in rem there (0.8125/0.875/0.9375/1.0625 rem) so strip and panel share one scale, and default the
  panel to the Distill look (EO-19).

## Screenshots

All under `<scratch>/ui-scan/ext-opus\`.
Suffix `-{light|dark}-{desk|phone}` (desk 1280x900, phone 390x844; side panel 420x800 / 360x800).

- `01-article-before-*` the plain demo article before Distill.
- `02-article-first-*`, `02s-article-strip-*` first sight on the article, no AI (page and strip element).
- `03-article-more-*`, `03-article-more-{page,do,check,settings,removed}-*` More on each tab, no AI (empty states, 1-step tour, rates error).
- `04-article-original-*` Original: the untouched page with "Back to Distill".
- `05-claims-first-*`, `05s-claims-strip-*` claims article with the stand-in model: underlines at first sight.
- `06-claims-more-{page,do,check,settings,removed}-*` More with AI results; `06-claims-more-page-scrolled-*` the end of This page.
- `07-claims-tour-*`, `07s-claims-tour-strip-*` a tour running: step text truncated.
- `08-form-before-*` Czech fault form before Distill.
- `09-form-translated-*`, `09s-form-strip-*`, `09-form-translated-full-*` the form translated in place, the row with Form/Keep Czech/Plain.
- `10-form-more-*` More on the form (form count; phone sheet with 150 px of content).
- `11-hlaseni-first-*`, `11-hlaseni-more-*` larger Czech form, no AI: duplicated address/hours in Do.
- `12-ask-idle-*`, `12-ask-answer-*` Ask this page before and after an answer.
- `13-translate-working-*`, `13-translate-done-*`, `13s-translate-strip-*` Czech article translating and done (h1 grows by a line).
- `14-consent-before-*`, `14-consent-first-*`, `14s-consent-strip-*` OneTrust-style banner, then rejected by Distill.
- `15-consent-settings-*`, `15-consent-settings-note-*` Settings with the consent outcome below the fold.
- `16-explain-offer-*`, `16-explain-shown-*` selection Explain offer and note (phone: offer hidden under the strip).
- `17-autoservis-first-*`, `17-autoservis-more-{page,do,settings,removed}-*`, `17-autoservis-more-settings-end-*` a small business page: contact, settings grid.
- `18-panel-{article,form}-*`, `18-panel-*-full-*`, `18-panel-form-wizard-*` side panel Read and Fill (page look; dark identical to light).
- `19-proof-idle-*`, `19-proof-done-*`, `19-proof-done-full-*` developer proof page at rest and after Run.
- `20-keys-more-focus-*`, `20-keys-tab4-*` keyboard pass (focus ring; More opened on the remembered Removed tab).
