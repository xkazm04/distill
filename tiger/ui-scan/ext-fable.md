# UI/UX scan - Chrome extension (caption strip, side panel, proof page)

Scanner: EF (Fable). Date: 2026-11-29. Read-only: nothing in the repo was edited, staged or committed.

How it was looked at: the built extension (`apps/extension/dist-e2e`, built 11:47 today, copied to scratch before use)
loaded in Playwright's Chromium through a throwaway script modelled on `apps/extension/e2e/harness.ts`; demo pages
served on 127.0.0.1:5204; 351 screenshots at 1280x900 and 390x844 (also 320, 768, 1920), light and dark; numbers read
from the live DOM (visible words, controls, headings, font sizes, heights, scroll sizes) and from the CSS.

- Screenshots: `<scratch>/ui-scan/ext-fable\` (file names below are relative to it)
- Raw numbers: `...\scratchpad\ui-scan\ext-fable-work\m-A.json` to `m-E.json`; scripts `capture.mjs`, `extra.mjs`, `contrast.mjs` in the same folder

Read these limits before trusting a finding:

- **Stand-in model.** The e2e build has no Firebase config and no Gemini Nano. AI states were driven with the build's
  own stand-in (`distill:e2e:fakeAi`), so texts starting `[EN]`, `[GIST]`, `[ASK]`, `[EXPLAIN]` are the stand-in's, and
  "This computer cannot run the AI model on the device" and "AI features are off in this copy of Distill" appear more
  than they will in the demo build. No finding below depends on those texts.
- **ECB rates.** My script blocks the ECB download as the harness does, so "The rates could not be downloaded" shows in
  every Settings shot. That is my setup. The layout of that error line is still a finding (EF-6).
- **The real side panel frame** was not driven (Playwright cannot); the panel ran as a 420x800 page, as the repo's own
  e2e does.
- **Real Nano timing, real sites** were not checked. Everything is from the demo pages in `apps/web/public/demo`.
- **The side panel's views** (`Workspace`, `Wayfill`, `FocusView`) are the web app's shared code; I judged them only as
  they sit in a 420 px panel. The web scanner owns their detail.

## Verdict

1. **Everything is on and announced at once.** One click on a Czech article leaves 10 marks on one screen of text, 8 controls in a 46 px row (the project's own bar is 5) and a More panel of about 545 words, 43 controls, 16 headings and 15 notes behind 5 tabs.
2. **Controls do not look like what they are, across four unrelated component sets.** About 23 "quiet" buttons are plain body text, the one outlined pill in the row is not a button, and the strip, side panel, on-page notes and proof page each define their own button, chip, radius and type scale (5 font sizes in the strip, 11 on one panel screen).
3. **The main paths are buried or below the fold.** A foreign-language form never offers the English guide (3 clicks away, under "What was removed"); in the 420 px panel the guided form's first input is at y=885 of 800; on a phone the half sheet leaves 40 to 129 px for content and the Ask answer lands off screen.

## Findings

Ranked by impact. "Translate demo" = `caption-translate.html` with the stand-in model, the busiest realistic page.

### EF-1 Show marks on the page only when asked for
- surface: extension   area: the page under the strip (claims, things to do)   files: `apps/extension/src/caption/claims.ts:184` (markClaims), `apps/extension/src/caption/actions.ts:328` (markActions), `apps/extension/src/caption/frame/Claims.tsx:169-172`, `apps/extension/src/caption/frame/Actions.tsx:73-75`, `apps/extension/src/caption/frame/main.tsx:133-145`
- evidence: marks go on by themselves after Clean, More shut. Translate demo: `distill-claim` 6 ranges + `distill-action` 1 + 3 inserted dates on 9 text blocks (`cap-translate-d-light-1-first.png`). Actions demo: 7 yellow washes in 4 of 6 paragraphs (`cap-actions-d-light-2-more-default.png`). Check demo: 6 underlined sentences fill 3 whole paragraphs (`e-check-light-4-page-marks.png`). One sentence on the explain demo carries a wash, an underline and an inserted date together (`explain-d-light-2-shown.png`). A judge's first sight of "the page made calmer" is a page with more ink on it than before.
- fix: default to no standing marks. Draw claim underlines only while More shows Check, a tour runs or Show me is pressed; draw action washes only while More shows the to-do part. Keep the momentary Show me highlight as is. Add one switch in Settings, "Keep marks on the page" (off by default, kept on the device like the other switches), for people who want today's behaviour. The inserted dates and prices stay (they are content), governed by their own switch.
- impact: high   effort: M   demo-visible: yes
- risk/law: no law. Tests that expect marks right after Clean must change: `e2e/caption-claims.spec.ts`, `caption-marks.spec.ts`, `caption-byline-actions.spec.ts`, `caption-check.spec.ts`, and the approved pictures `page-claims-*`, `page-actions-*`.

### EF-2 Cut the first line to five controls with one clear order
- surface: extension   area: strip, first sight   files: `apps/extension/src/caption/frame/main.tsx:266-280`, `apps/extension/src/caption/frame/lineParts.ts:58-75`, `apps/extension/src/caption/frame/FirstLine.tsx`, `apps/extension/src/caption/frame/caption.css:15-38`, `docs/caption.md:33`
- evidence: `docs/caption.md:33` sets "at most 5 controls". Measured tab stops in the row at 1280: article 5, claims 6, Czech form 5, translated form 6, translate demo 8 (6 removed / 6 claims / 1 to do / On this device / Keep Czech / Plain / More / Original), translated form with errors 8 (`translate-d-light-2-done.png`, `formtranslate-d-1.png`). Three control heights share the 46 px row (26, 32, 34 px). The chip order is fixed with "removed" first (`lineParts.ts:66`), so the least useful number always leads.
- fix: row = mark, sentence, at most ONE fact chip, source chip, spacer, at most ONE contextual action, More, Original. Chip priority: to do, then claims, then the date, then removed. Fold the removed count into the sentence ("Cleaned 6 things · in English"). Contextual action by page: "Keep Czech" / "Show English" when a translation is on, "Guide me in English" on a form (EF-7), "Try again" on a failed run, otherwise none. Move Plain into More, This page, as a switch "Plain words". All row controls 32 px high, chips 24 px.
- impact: high   effort: M   demo-visible: yes
- risk/law: the source chip stays (law). `e2e/caption-translate.spec.ts` counts 4 row buttons and `caption-plain.spec.ts` presses `cap-plain` in the row: keep the test ids, move the control. `lineParts.test.ts` fixes the chip order.

### EF-3 Make buttons look like buttons and status look like status
- surface: extension   area: strip row and every section of More   files: `apps/extension/src/caption/frame/caption.css:20-38`, `apps/extension/src/caption/frame/more.css:9-17`, `apps/extension/src/caption/frame/kit.tsx:180-200`, `apps/extension/src/caption/frame/main.tsx:272`
- evidence: `.btn.quiet` has a transparent border and background and body-weight text (`caption.css:26`). It is used for More, Original, Plain, Keep Czech, Try again, End, Back, Full screen, Close, every Show me (12 on the translate demo), every Show (6) and Copy. In `cap-claims-d-light-3-more-check.png` each row ends "Show me [Check]": one looks like a label, one like a button. The only outlined pill in the row is the source chip, which is a `span` with `cursor: help` and `tabIndex=0` that does nothing on Enter. The chips that are buttons (`.fact-in`) are borderless washes at 1.16:1 against the strip (light) and 1.26:1 (dark).
- fix: three button variants and two chip variants, used everywhere (see Design system). In the row: More and Original become secondary buttons (1 px full-strength `--line` border). In rows: Show me / Show / Copy become small ghost buttons with a standing `--k-wash` fill and a 16 px icon. Fact chips get a 1 px border and a trailing "›". The source chip drops its outline for a tinted fill and becomes a real button (EF-8). Rule to hold: an outline means "press me", a tint means "status".
- impact: high   effort: M   demo-visible: yes
- risk/law: all 26 approved pictures in `e2e/caption-visual.spec.ts-snapshots` change. `contrast.test.ts` in the frame folder holds the chip contrast floors.

### EF-4 Give a foreign-language form one obvious next step
- surface: extension   area: strip on a form, hand-off to the side panel   files: `apps/extension/src/caption/frame/FormCheck.tsx:60-72`, `apps/extension/src/caption/frame/main.tsx:177-183,246`, `apps/extension/src/caption/frame/Removed.tsx:43-57`, `apps/extension/src/sidepanel/main.tsx:113-117`, `apps/web/src/ui/Workspace.tsx:44`
- evidence: on the Czech form the first sight reads "Cleaned · page in Czech | 3 removed | No AI used | Form 1 of 6 · Next | More | Original" (`cap-formcs-d-light-1-first.png`). Nothing says Distill can walk the person through it in English, which is the product's headline. The way there is More, "What was removed", "Open the full Distill panel" (`cap-formcs-d-light-2-more-default.png`): 3 clicks, under an unrelated heading, and the panel then opens on Read, not on Fill a form. "Form 1 of 6 · Next" reads as page 1 of 6; at 390 px it is "1 of 6 · Next" with no noun (`cap-formcs-p-light-3-more-do.png`).
- fix: when `report.kind === "form"` or the page has `ROW_MIN_FIELDS` fields, the row's one contextual action is a primary button "Guide me in English" (the reader's language name). It calls `chrome.sidePanel.open({ tabId })` as the existing link does and writes `chrome.storage.session["distill:panel:view"] = "wayfill"`; `sidepanel/main.tsx` reads that once and passes `initialTab="wayfill"` (the prop exists). Move the counter into More as "1 of 6 fields filled" with the link "Go to the next empty field".
- impact: high   effort: M   demo-visible: yes
- risk/law: values stay on the device (the panel's own path, unchanged). This touches the owner's decision of 2026-11-21 that the strip suggests no next step (`main.tsx:2-3`): it is an offered button, nothing starts by itself, but the owner should confirm. `e2e/caption.spec.ts:69` ("the strip offers only the form's next empty field") must change.

### EF-5 Reduce More from five tabs to four and give it one fixed height
- surface: extension   area: More   files: `apps/extension/src/caption/frame/parts.ts:7-17`, `apps/extension/src/caption/frame/More.tsx:166-182,188-210`, `apps/extension/src/caption/frame/main.tsx:217-250`, `apps/extension/src/caption/frame/more.css:25-38`
- evidence: translate demo, all five parts together: about 545 words, 43 controls, 16 headings, 15 notes (`m-A.json`, `cap-translate-d-light-3-more-*.png`). 21 different `<Section>` components can appear. "What was removed" is a whole tab for 45 words and also holds the unrelated "Distill" block. The body keeps the height of the tallest part seen (`More.tsx:176`): after Do (703 px) the Removed part has 38 words inside a 703 px scroll area in a 358 px window, so a nearly empty tab scrolls through blank space (`cap-actions-d-light-3-more-removed.png`, `cap-article-d-light-3-more-removed.png`).
- fix: tabs "This page" (ask, gist, facts), "To do" (actions and contacts merged, the form line, tours), "Check" (claims), "Changes" (what Distill did here: the removed list first, then the switches of EF-6). Give the body a fixed height, `min(45vh, 360px)`, scrolling inside, and delete the tallest-so-far logic: the tab row then never moves and no part scrolls through nothing. Put "Open side panel" and "Close Distill" in a slim footer of More, the same on every tab (EF-8).
- impact: high   effort: L   demo-visible: yes
- risk/law: `parts.test.ts`, `e2e/caption-parts.spec.ts`, and every spec that calls `showPart`/`chooseTab` with `cap-tab-settings` or `cap-tab-removed`. The "removed" chip must open Changes.

### EF-6 Turn Settings into one list of switch rows
- surface: extension   area: More, Settings   files: `apps/extension/src/caption/frame/Comfort.tsx:29-31`, `Dark.tsx:74-80`, `Terms.tsx:114-134`, `Tables.tsx:44`, `Consent.tsx:65-71`, `Calm.tsx:31`, `Remember.tsx:162-172`, `apps/extension/src/caption/frame/caption.css:116-118`, `apps/extension/src/caption/frame/kit.css:71-73`
- evidence: 6 headed sections for 9 controls and 5 notes; three headings repeat their only switch ("Dark page" / "Dark page", "Reading" / "Easier to read", "Tables and links" / "Link notes"). 529 px of content in a 358 px window at 1280, cut mid-switch (`cap-article-d-light-3-more-settings.png`); 987 px in a 310 px window at 390, more than three screens (`cap-translate-p-light-3-more-settings.png`). A failed line stacks as icon, two lines of text, then "Try again" on its own row in the 300 px column.
- fix: one list, no per-row heading. Each row: switch, label, and a quiet 13 px state at the right ("4 parts", "3 dates", "rejected here"). Rows: Easier to read; Dark page; Prices and dates my way [currency select]; Readable tables; Link notes; Reject cookie banners [this site / every site]; Calm motion (when it held something); Always clean this site. Two columns from 720 px, row height 40 px (44 on a phone). One footnote for the whole list: "Kept on this device." A failed row shows its reason in the state slot with an inline "Try again".
- impact: high   effort: M   demo-visible: yes
- risk/law: consent law intact (the switch and "never presses Accept" stay, the latter as the row's title and the footnote). Tests read `cap-consent-note`, `cap-terms-line`, `cap-dark-note`: keep the test ids on the state text.

### EF-7 Fix the unreadable Call and Write buttons
- surface: extension   area: More, Contact and things to do   files: `apps/extension/src/caption/frame/caption.css:20-22,103`, `apps/extension/src/caption/frame/kit.tsx:198`
- evidence: `.btn` sets no `color` and only `button` inherits it (`caption.css:7`), so `a.btn` keeps the browser's link blue: computed `rgb(0, 0, 238)` in both schemes (`m-E.json`, `e-contact-*`). On the dark strip that is 1.58:1 against `#371C46` (`cap-autoservis-d-dark-3-more-do.png`, `cap-claims-d-dark-3-more-do.png`). In light it is 9.4:1 but the wrong colour beside every other button.
- fix: add `color: var(--fg);` to `.btn` (and `a.btn:visited { color: var(--fg); }`).
- impact: high   effort: S   demo-visible: yes
- risk/law: none. Worth a line in `contrast.test.ts` or the axe run on `caption-autoservis` in dark, which did not catch it.

### EF-8 Make "where it ran" and the model state reachable, and move Distill's own controls out of "What was removed"
- surface: extension   area: source chip, model line, Close   files: `apps/extension/src/caption/frame/main.tsx:270-273,246-248`, `apps/extension/src/caption/frame/Translate.tsx:452-470`, `apps/extension/src/caption/frame/Removed.tsx:43-57`
- evidence: the reason behind the chip exists only as a `title` tooltip, so it cannot be read on touch or by keyboard; the chip is a tab stop that does nothing. The model state line and "Close Distill on this page" sit at the bottom of the What was removed tab: closing Distill is More, What was removed, Close (3 clicks). While a translation runs the chip still says "No AI used" (`translate-d-light-1-working.png`).
- fix: the chip is a button that opens a small panel above it (a section of the sheet on a phone): one line per AI result ("Translation: on this device", "Web check: in the cloud, sentences were sent to Google"), then the model state with its Download button. While a task runs the chip reads "Working on this device..." with the kit's breathing dot. Close and Open side panel go to the footer of More (EF-5).
- impact: high   effort: M   demo-visible: yes
- risk/law: strengthens "say where it ran". Many specs assert the chip's `title` and `data-*` attributes: keep both on the button.

### EF-9 Stop the remembered tab from overriding the page's best tab
- surface: extension   area: More, which part opens   files: `apps/extension/src/caption/frame/parts.ts:49-53,68-96`
- evidence: `pickPart` returns the remembered part before the preferred one. Memory is per origin, and every demo page shares one origin. In my run, after What was removed was opened once, More opened on What was removed on the claims page, the actions page (7 things to do) and both forms (`cap-claims-d-light-2-more-default.png`, `cap-actions-d-light-2-more-default.png`). The same will happen in the recording.
- fix: remove the per-site memory (`loadChoice`, `saveChoice`, `PARTS_KEY`) and always open on `defaultPart`; a chip still opens its own part. If the memory must stay, let it apply only when `defaultPart` returns "page".
- impact: high   effort: S   demo-visible: yes
- risk/law: none. `parts.test.ts` and `e2e/caption-parts.spec.ts:133` ("the choice is kept per site on the device").

### EF-10 Do not render empty or unavailable sections
- surface: extension   area: More, all parts   files: `apps/extension/src/caption/frame/Ask.tsx:110-114`, `Byline.tsx:70-76`, `Claims.tsx:156-158`, `Removed.tsx:18-19`
- evidence: with no model, the default tab of a plain article is two headings over two "nothing" lines, 31 words and 0 controls (`cap-article-d-light-2-more-default.png`): "Ask this page / Asking is off...", "Who wrote this and when / No date on this page." The Check tab is a heading and "Finding the claims worth checking needs an AI model, and none can run here." (17 words, 0 controls). A form with nothing removed shows "What was removed (0 of 0)". On the shop page the dead Ask line sits above the product facts (`cap-shop-d-light-3-more-page.png`).
- fix: a section with nothing to show returns null, so its tab disappears by the existing rule (`More.tsx:138-147`). Say what is unavailable once, in the chip's panel (EF-8) and as a single last line of This page: "Ask, the gist and claims need an AI model. None can run on this computer." "No date on this page" becomes a muted line inside the facts, not a section.
- impact: high   effort: S   demo-visible: yes
- risk/law: the values law asks that a feature with no local model "says so instead of degrading": the single line and the chip panel keep that. Tests: `caption-ask.spec.ts` (`cap-ask-unavailable`), `caption-claims.spec.ts` ("More says why"), `caption-byline-actions.spec.ts` (`cap-byline-nodate`).

### EF-11 Present Ask as the main thing in This page, and bring the answer into view
- surface: extension   area: More, This page, Ask   files: `apps/extension/src/caption/frame/Ask.tsx:110-160`, `apps/extension/src/caption/frame/caption.css:170-176`, `apps/extension/src/caption/frame/main.tsx:218-224`
- evidence: Ask is the second section, a 34 px input with a small outlined "Ask". The answer is a 15 px line in the same style as the notes around it, cut by the row at 1280 (`ask-d-light-2-answer.png`). At 390 the answer is not on screen at all after pressing Ask: the input is the last visible thing in the half sheet (`ask-p-light-2-answer.png`); nothing in `frame/*.tsx` calls `scrollIntoView`. A 17-word privacy note sits under the box at all times.
- fix: Ask goes first. Input 40 px, "Ask" as the primary button. The answer in a card (`--note-bg`, 17 px, radius 10, padding 12) with a foot row: source chip, Show me. When the answer or a refusal arrives call `scrollIntoView({ block: "nearest" })` on it and, on a phone, set the sheet to full. Replace the note with 4 words under the input, "Answered on this device.", since the chip repeats it.
- impact: high   effort: S   demo-visible: yes
- risk/law: the question stays a values task on the device (unchanged). `caption-ask.spec.ts` asserts the long note's text.

### EF-12 Fit the phone strip in one row
- surface: extension   area: strip at 560 px and under   files: `apps/extension/src/caption/frame/caption.css:60-73`, `apps/extension/src/caption/frame/more.css:42-50`, `apps/extension/src/caption/frame/lineParts.ts:95-104`, `apps/extension/src/caption/frame/Tours.tsx:132-136`
- evidence: 111 px, 13.2% of 844 (13.9% at 320x800), for 3 to 5 items. The second row holds only "More" and "Original" as borderless words (`cap-article-p-light-1-first.png`). The facts fold into "+3" (translate), "+2" (actions: "7 to do" hidden while "3 removed" shows), "+1" (claims) while row one has about 100 px free (`cap-translate-p-light-1-first.png`, `cap-actions-p-light-1-first.png`). A tour takes 133 px, 15.8%, three lines repeating the sentence that is highlighted directly above (`state-p-light-tour.png`).
- fix: one 56 px row: mark, short sentence, source chip, then More and Original as 44 px bordered buttons at the right. No fact chips on a phone: they are the counts on More's tabs. Tour line on a phone: "2 of 7 · Main point", the kind only.
- impact: high   effort: M   demo-visible: yes (if a phone width is shown)
- risk/law: `BAR.sharePhone` (15%) gets easier. Pictures `strip-*-phone` and the fold tests in `lineParts.test.ts` and the "first line" e2e change.

### EF-13 Shrink the phone sheet's chrome
- surface: extension   area: More as a bottom sheet   files: `apps/extension/src/caption/frame/More.tsx:41-99,188-189`, `apps/extension/src/caption/frame/more.css:52-68`
- evidence: in the half sheet (422 px) the first row of content starts 182 px below the sheet's top and 129 px are left for it; on Check, where the legend adds 3 lines, it starts at 271 px and 40 px are left, about one and a half lines (`cap-claims-p-light-3-more-check.png`, `m-E.json` `e-sheet-half`). Above the content sit three 44 px bars: Full screen / grip / Close, then Plain or Keep Czech, then the tabs.
- fix: drop the "Full screen" text button (the grip already toggles, and has the keyboard keys); make Close a 44 px icon button on the grip's line; move the row's controls (Keep Czech, Plain, form, video) into This page instead of a bar of their own. Open the sheet at 70% rather than 50% when the chosen part is longer than the half sheet shows.
- impact: med   effort: M   demo-visible: yes (phone)
- risk/law: `cap-sheet-size` is used in `e2e/caption-parts.spec.ts:249`, `caption-keyboard.spec.ts` and `caption-a11y.spec.ts`.

### EF-14 Merge duplicate rows in "To do" and line up their actions
- surface: extension   area: More, Do   files: `apps/extension/src/caption/frame/Actions.tsx:76-92`, `apps/extension/src/caption/frame/Contact.tsx:46-64`, `apps/extension/src/caption/frame/caption.css:97-102`, `apps/extension/src/caption/frame/kit.css:39-48`
- evidence: on the garage page the same phone number is listed twice, in "What this page asks of you" with Call / Show me / Copy and in "Contact" with Call / Copy / Show on page: two orders and two names for one action (`cap-autoservis-d-dark-3-more-do.png`). The Hours row prints its text twice, bold and again beneath. The action buttons start at x=552, 665 and 930 in adjacent rows. Actions demo: 271 words and 27 controls in this one tab, 703 px in a 358 px window.
- fix: drop from Contact any item whose value is already an action row. One order everywhere: primary (Call / Write / Open), Show me, Copy; the name is always "Show me". Fixed action columns (`grid-template-columns: var(--k-label) minmax(0,1fr) 64px 88px 64px`) so buttons align down the list. Hide the sub line when it equals the text.
- impact: med   effort: M   demo-visible: yes
- risk/law: none. `caption-find.spec.ts` counts contact items on the garage page.

### EF-15 Lay verdicts under the claim, and ask for consent once above the list
- surface: extension   area: More, Check   files: `apps/extension/src/caption/frame/ClaimCheck.tsx:294-304,309-360,365-390`, `apps/extension/src/caption/frame/Claims.tsx:169-185`, `apps/extension/src/caption/frame/caption.css:142-167`
- evidence: pressing Check on a row replaces that row's button with the pink consent box, which squeezes the claim into an ellipsis ("about 6 million more than the town council...") (`e-check-light-2-consent.png`). After checking, each verdict sits in the right-hand action column: pill, cloud chip, reason, 2 source links, "Search on Google", the suggestions frame, "Distill left out 1 part...": 8 elements about 200 px tall beside a claim centred in the row, so one claim fills the visible area (`e-check-light-3-verdicts.png`). Every row carries the same magnifier icon, 6 identical icons.
- fix: consent appears once at the top of Check, full width, never inside a row. A verdict renders under its claim across the full width: line 1 pill, source chip, first source; a "Details" disclosure holds the reason, the other sources and the suggestions. Drop the icon when every row has the same one.
- impact: med   effort: M   demo-visible: yes (if the web check is shown)
- risk/law: consent law intact (still asked before anything is sent). Google's terms for grounded answers expect the Search Suggestions to be shown with the answer: confirm that a disclosure satisfies them, or keep the suggestions row visible and collapse only the reason and extra sources. `caption-check.spec.ts`.

### EF-16 Cut the legends and helper notes
- surface: extension   area: More, every part   files: `apps/extension/src/caption/frame/MarksKey.tsx:25-38`, `Actions.tsx:74`, `Claims.tsx:171`, `Tours.tsx:191`, `FormCheck.tsx:87`, `Gist.tsx:106`, `Product.tsx:68`, `Video.tsx:104`, `Byline.tsx:77`, `Ask.tsx:24-27`, `Explain.tsx:20-23`
- evidence: 15 notes in one More on the translate demo. Check opens with a line and a 6-item legend of underline styles before any claim, 5 of which mean nothing until a check has run (`cap-claims-d-light-3-more-check.png`). On the page a solid and a dotted 1.5 px underline cannot be told apart at reading size (`e-check-light-4-page-marks.png`). Do opens with "Found by patterns on this device, no AI. Highlighted on the page." plus a 2-item legend. Blocker sentences run to 31 words ("This site does not let the AI model on this device run inside the strip, and your question is never sent to the cloud, so asking is not available here.").
- fix: remove `MarksKey` from the sections; with EF-1 the marks appear only while their list is open, and each verdict pill already names itself. Where a non-AI result needs its source said, use a small "No AI" status chip in the section header instead of a sentence. Shorten: Tours note deleted; Form note "Counts filled fields, never what is in them."; blockers "Not available on this site. Your question never leaves this device." (11 words) and the three siblings likewise.
- impact: med   effort: S   demo-visible: yes
- risk/law: "say where it ran" is kept by the header chip. `caption-marks.spec.ts` asserts `cap-marks-key`; several specs assert the long sentences.

### EF-17 Keep one reading width for the whole column
- surface: extension   area: the cleaned page ("Easier to read")   files: `apps/extension/src/caption/comfort.ts:103,186-188`
- evidence: the line-length limit is set per block, and only on blocks that wrap. After Clean on `article.html`: h1 900 px, paragraphs 522, h2 900, list 900, quote 820: three right edges in one column (`cap-article-d-light-1-first.png`, `m-E.json` `e-measure-article`). Translate demo: paragraph one 577 px, paragraph two 920. Claims demo: paragraphs 593 to 606, the last one 920. Settings says "Easier-to-read text on 2 parts of the page".
- fix: when any block of the main text needs the limit, apply the same `max-width` to the main text's container (or to every direct block child, headings and lists included) so the column has one right edge; keep tables and media free to be wider.
- impact: med   effort: M   demo-visible: yes
- risk/law: none ("the original page is never lost" holds: Original and the switch still undo it). `caption-layout.spec.ts`, `caption-comfort` cases and the pictures `page-comfort-desktop`, `page-reflow-desktop`.

### EF-18 Open the side panel in the Distill style
- surface: extension   area: side panel theme   files: `apps/extension/src/sidepanel/look.tsx:66,108-121`, `apps/extension/src/sidepanel/panel.css:4-8`
- evidence: the default look is "Match this page" (`useState<Look>("page")`). On the demo article the panel takes Georgia and the page's link blue as its accent, with a lavender notice and a pink focus underline (`panel-light-article-read.png`); the same view in the Distill style is coherent with the strip (`panel-light-article-read-distillstyle.png`, `panel-dark-article-read-distillstyle.png`). The repo's own `apps/extension/docs/panel-garish.png` shows the worst case. So the strip (always brand) and the panel beside it look like two products, and the panel changes face on every site. The control for it is a page footer under every view.
- fix: default `look` to `"distill"`; keep "Match this page" as an opt-in. Move the Look select out of the footer into the drawer's settings.
- impact: high   effort: S   demo-visible: yes
- risk/law: none. `look.test.ts` and the `look-note` expectations in `e2e/extension.spec.ts`.

### EF-19 Get the panel's content above the fold at 420 px
- surface: extension (shared web UI)   area: side panel, all views   files: `apps/web/src/ui/Workspace.tsx:339-372`, `apps/web/src/ui/Wayfill.tsx:936-1031`, `apps/web/src/ui/styles.css:525-570`
- evidence: at 420x800 five bands stack before content: Menu + Distill (50 px), the view strip (55), the page title and language tag (47), a notice (60), then the view's own toolbar with the same title again. Read: the article starts at y=350, 44% down (`panel-light-article-read.png`). Fill a form: the title appears twice, and two counters ("0 of 11 answered", "Step 1 of 11" with a bar) sit 60 px apart (`panel-light-form-step1.png`). Guided form: the first input is at y=885 and Next at y=1220 in an 800 px panel, after three pink boxes (`panel-light-guided-step1-full.png`). 11 font sizes on that one screen (11.2 to 22.4 px) and four weights.
- fix (panel width only, under the existing narrow breakpoint): hide the `ws-head` title row when the view prints the title itself; merge the two counters into the step bar ("Step 1 of 11 · 0 answered"); collapse the guide's provenance box to one line with a "About this guide" disclosure; make Back / Skip / Next a sticky foot of the card. Target: first input at y of 400 or less on the guided demo.
- impact: high   effort: M   demo-visible: yes
- risk/law: the guide's provenance (who reviewed it, draft or example) must stay one press away and its kind chip visible ("Only a named person reviews a guide"). Shared with the web app: coordinate with the web scanner's items on Wayfill.

### EF-20 Show a failed run as a failure, with its reason and its retry together
- surface: extension   area: strip, failed translation   files: `apps/extension/src/caption/frame/lineParts.ts:48`, `apps/extension/src/caption/frame/Translate.tsx:472-478`, `apps/extension/src/caption/frame/status.ts:51`
- evidence: "Not translated from Czech" is drawn exactly like a success line; the reason ("the AI is busy right now") is only in the hidden status text and the tooltip; "Try again" is a quiet word 400 px to the right, next to Plain (`translate-failed-d.png`). At 390 the row shows "Not translated +2 No AI used" and no retry: it is inside More (`translate-failed-p.png`).
- fix: sentence "Not translated: the AI is busy" with the kit's alert icon before it; "Try again" as the row's one contextual action (EF-2), bordered, on a phone too.
- impact: med   effort: S   demo-visible: only if a run fails
- risk/law: none. `caption-states.spec.ts`.

### EF-21 Draw control boundaries at 3:1
- surface: extension   area: buttons, inputs, strip edge   files: `apps/extension/src/caption/frame/caption.css:11,21,36,172-173,179-180`, `apps/extension/src/caption/frame/kit.css:11`, `apps/web/src/ui/theme/roles.ts:36-49`
- evidence: `--line` is held to 3:1 by `CONTRAST_FLOORS`, but the strip thins it with `color-mix`: button border (75%) 2.33:1 light, 2.63:1 dark; Ask input border (70%) 2.19:1; "No AI used" chip border (60%) 1.93:1; the strip's top edge (50%) 1.70:1 against the page. Computed in `contrast.mjs` from `brand.ts`.
- fix: borders of anything pressable or typed into use `var(--line)` at full strength (3.29:1 light, 3.57:1 dark). Keep the thin mixes for dividers only. Separate the strip from the page with a shadow (`box-shadow: 0 -6px 16px color-mix(in srgb, var(--fg) 10%, transparent)`) plus the hairline.
- impact: med   effort: S   demo-visible: yes (crisper)
- risk/law: none; `npm run check-tokens` stays green (roles and `color-mix` only).

### EF-22 Send a chip to its own section, not only to its tab
- surface: extension   area: chips opening More   files: `apps/extension/src/caption/frame/main.tsx:115`, `apps/extension/src/caption/frame/lineParts.ts:72-73`, `apps/extension/src/caption/frame/More.tsx:149-155`
- evidence: "cookies rejected" and "paused 1 video" open Settings at its top; the Cookie banners section is fifth of six and off screen at both sizes (`consent-d-light-2-settings.png`, `consent-p-dark-2-settings.png`). The person pressed a chip about cookies and sees Dark page.
- fix: `FactChip` gains `section?: string` (the section's id); `openPart(part, section)` scrolls it into view after the part shows and gives it a 1.5 s `--k-wash` flash. With EF-6 most rows will already be visible.
- impact: med   effort: S   demo-visible: yes
- risk/law: none.

### EF-23 Let the tab row show that it scrolls
- surface: extension   area: More tabs at narrow widths   files: `apps/extension/src/caption/frame/more.css:25-26,42-46`
- evidence: at 390 with five tabs the last count is cut ("Removed (" in `cap-translate-p-light-2-more-default.png`); at 320 the last tab is a single letter at the edge (`e-width-320-more.png`). `scrollbar-width: none` hides the only hint.
- fix: with four tabs (EF-5) and short labels they fit 320 px at `flex: 1 1 0`; also add a 16 px fade at the row's end when `scrollWidth > clientWidth`.
- impact: low   effort: S   demo-visible: phone only
- risk/law: none.

### EF-24 Offer a tour only when it has three steps or more
- surface: extension   area: More, Tours   files: `apps/extension/src/caption/frame/Tours.tsx:186-204`
- evidence: the article offers "Before you go ... 1 step." under a "Tours 1" heading and a 20-word note (`cap-article-d-dark-3-more-do.png`): five lines of interface to step through one highlighted sentence that Show me already shows.
- fix: `buildTours(...).filter((t) => t.items.length >= 3)`; delete the note; render tours as one row of buttons with the step count inside ("Just the facts · 7").
- impact: low   effort: S   demo-visible: yes
- risk/law: none. `Tours.test.ts`, `e2e/caption-tours.spec.ts`.

### EF-25 Give the on-page notes Distill's look
- surface: extension   area: Explain note, link notes   files: `apps/extension/src/caption/marks.ts:58-72`, `apps/extension/src/caption/explain.ts:38-44`, `apps/extension/src/caption/links.ts`
- evidence: the notes use system colours and `system-ui` 13 px with a `GrayText` border and a default-looking button (`explain-d-light-2-shown.png`, `e-links-note.png`). They read as browser tooltips, a third visual language beside the strip and the panel. The link note covers the link it describes.
- fix: keep the closed shadow root and the system colours under `forced-colors`, but otherwise set the note's colours from the brand values the content script can carry as constants (light and dark by `prefers-color-scheme`): card background, `--fg` text, 1 px `--line` border, radius 10, 14 px text, the small Distill mark before the title. Place the link note below the link's line box.
- impact: med   effort: M   demo-visible: yes (Explain)
- risk/law: the content script must not load fonts or reach the network (it does not today): use the system font stack with brand colours. `check-tokens` does not scan `caption/*.ts`, so literals there are allowed but should come from one exported constant.

### EF-26 Bring the keyboard to Original sooner
- surface: extension   area: keyboard order   files: `apps/extension/src/caption/frame/main.tsx:185-194,266-280`
- evidence: from the top of the translate demo, Original is the 13th Tab press: 5 page controls, then 8 stops in the strip with Original last (`m-E.json` `e-keyboard-d`). Every stop has a visible 3 px ring (good). Esc already returns from Original, but nothing goes to it.
- fix: with EF-2 the strip has 5 stops. Add a key that toggles Original while focus is in the strip (for example `O`, shown in the button's title), and state it in the strip's accessible description.
- impact: low   effort: S   demo-visible: no
- risk/law: supports "the original page is never lost". `caption-keyboard.spec.ts` lists the stops in order.

### EF-27 Keep one wording for the strip's status
- surface: extension   area: strip text   files: `apps/extension/src/caption/frame/status.ts`, `apps/extension/src/caption/frame/lineParts.ts:35-56`, `apps/extension/src/caption/frame/main.tsx:196,268-269`
- evidence: a screen reader hears "Removed 6 distractions · Translated from Czech · 6 claims to check · 1 thing to do" while the eye reads "Cleaned · in English / 6 removed / 6 claims / 1 to do". Two functions build two texts for the same state, and they have already drifted ("Translated from Czech" against "in English").
- fix: build the status string from `sentence()` and `chips()` (sentence, then each chip's `title` without "Open ..."), and retire `statusLine` and the `with*` wrappers.
- impact: low   effort: M   demo-visible: no
- risk/law: nearly every caption spec matches `cap-status` text: a wide but mechanical test change.

### EF-28 Let the strip follow the page's lightness, not only the system's
- surface: extension   area: strip theme   files: `apps/extension/src/caption/frame/main.tsx:45-53`
- evidence: with the system in dark mode and a white page, the strip and More are an aubergine slab over 45% of a white page (`cap-article-d-dark-3-more-do.png`).
- fix: the page side already reads the page's colours for the panel (`src/pageTheme.ts`); pass one bit ("page is light / dark") with the Clean report and bind `BRAND_LIGHT` on a light page even in system dark, unless Dark page is on.
- impact: low   effort: S   demo-visible: only in dark mode
- risk/law: none. Dark pictures `strip-*-dark-*` change.

### EF-29 Stop repeating on-screen facts in More
- surface: extension   area: More, This product and Chapters   files: `apps/extension/src/caption/frame/Product.tsx:59-68`, `apps/extension/src/caption/frame/Video.tsx:89-104`
- evidence: on the shop page More lists price, old price, stock, delivery, warranty and returns with 7 "Show me" buttons while the same six facts are in view directly above the strip (`cap-shop-d-light-3-more-page.png`).
- fix: show a fact row only when its source is off screen or came from structured data; otherwise one line: "Price, stock, delivery, warranty and returns are on the page. [Show me the price]".
- impact: low   effort: M   demo-visible: yes (shop demo)
- risk/law: none. `caption-video-product.spec.ts`.

### EF-30 Small ones
- surface: extension   area: side panel states, proof page   files: `apps/extension/src/sidepanel/accessView.tsx:17-36`, `apps/web/src/ui/Workspace.tsx:296-334`, `apps/extension/src/proof/proof.css:21-26`
- evidence: (a) Access needed: the only button is the widest grant, "Allow on all sites"; the reassurance is the smallest text (12.75 px) and the instruction the largest (`panel-light-access-needed.png`). (b) The drawer behind Menu is 60% blank at the panel's width: views live in the strip, so it holds only the model card and three settings at the bottom (`panel-light-menu.png`). (c) Proof page at 390: six table columns in 353 px, one word per line, the page 5,362 px tall and 2 px wider than the window (`proof-p-dark-2-done.png`).
- fix: (a) lead with the one-page step as a numbered instruction with the toolbar icon drawn, and style "Allow on all sites" as a secondary button under it. (b) Align the drawer's content to the top, or replace Menu with a gear that opens just the settings. (c) Wrap each table in `overflow-x: auto` with `min-width: 720px` (developer page).
- impact: low   effort: S   demo-visible: (b) yes, others no
- risk/law: (a) is the permission step: wording must stay exact about what each grant allows.

## Design system proposal

What exists today, from the CSS:

| | strip (`caption/frame/*.css`) | side panel (`apps/web/src/ui/styles.css`, `sidepanel/panel.css`) | on-page notes (`caption/marks.ts`) | proof (`proof/proof.css`) |
|---|---|---|---|---|
| units | px | rem | px | px |
| font sizes | 11, 13, 14, 15, 17 (tokens `--k-fs-*` in `kit.css:6`, but 18 raw px values beside them) | 30 distinct values, .7 to 1.75 rem | 12, 13, 14 | 13, 14, 15, 18, 26 |
| weights | 400, 600 | 400, 500, 600, 700 | 600, 700 | 400, 600, 700 |
| radius | 2, 3, 5, 6, 7, 8, 9, 999 px | 21 distinct values, `--radius` 14 px | 6, 8 | 8, 9, 12 |
| button | 1 px border at 75% `--line`, radius 9, 34 px, weight 400 | 2 px `--fg` border, radius 14, 44 px, weight 700, hard shadow on primary | system `ButtonFace` | 1 px, radius 9, own padding |
| source chip | 1 px outline pill, 14/600, 7 px marker | 2 px border, .85 rem/700, tinted fill, diamond for cloud | plain 12 px text | plain text |
| control heights | 22, 24, 26, 28, 30, 32, 34, 36, 44, 45 | 28 to 47 | 28 | 40 |
| gaps | 22 distinct `gap` values, 6 px the most used though it is not in `--k-sp-*` | rem values | - | - |

Target, one set for all four surfaces. Put it in one file both apps import (for example
`apps/web/src/ui/theme/scale.css`, values as custom properties beside the colour roles) and have `kit.css` alias its
`--k-*` names to it.

- **Type scale (px at a 16 px root):** 13 meta, 15 body, 17 section title and answers, 22 view title, 28 page title (web
  only). The strip uses 13 / 15 / 17 only: retire 14 and 11. Weights 400 and 600; Fredoka only for 17 and up.
- **Spacing:** 4, 8, 12, 16, 24, 32. Retire 2, 5, 6, 10 and 14 (6 becomes 8 between controls, 4 inside chips).
- **Radius:** 6 (inputs, small buttons, verdict pills), 10 (buttons, answer cards, strip sections), 14 (panel cards, the
  existing `--radius`), 999 (chips, switches).
- **Control heights:** 32 compact (strip at desktop), 40 default (panel), 44 touch (anything at 560 px and under).
- **Colour:** the 14 roles in `apps/web/src/ui/theme/roles.ts` stay the only colours. Add three named mixes so files stop
  inventing their own: `--wash: color-mix(in srgb, var(--fg) 9%, transparent)` (today's `--k-wash`), `--divider:
  color-mix(in srgb, var(--line) 35%, transparent)` (today's `--k-quiet`), `--tint: color-mix(in srgb, currentColor 10%,
  transparent)`. Borders of pressable things use `--line` at full strength.
- **Elevation:** two levels. Level 0 flat. Level 1 for what floats over the page (the strip, the sheet, on-page notes):
  `0 -6px 16px color-mix(in srgb, var(--fg) 10%, transparent)`. Retire the panel's hard offset card shadow in the
  extension.
- **Buttons, three variants and two sizes:**
  - primary: `--accent` fill, `--accent-fg` text, weight 600. One per surface at a time (Next, Ask, Guide me in English,
    Back to Distill, Check facts).
  - secondary: transparent, 1 px `--line`, `--fg` text. The default for anything pressable in a row (More, Original,
    Check, Call, tour names).
  - ghost: `--wash` fill, no border, `--fg` text, usually with a 16 px icon. For repeated row actions (Show me, Copy,
    Show).
  - link: underlined text, only inside sentences.
  - sizes: 32 px / 13 px text, and 40 px / 15 px text; both become 44 px at 560 px and under.
- **Chips, two variants:**
  - status (not pressable unless it opens its own panel): `--tint` fill, no border, 13 px/600, with the shape marker kept
    so colour is never the only signal: circle = on this device, diamond = in the cloud, square = your agent, hollow
    square = no AI. Same marker shapes in strip and panel (today the cloud marker differs between them).
  - count / fact (pressable): 1 px `--line` border, 13 px/600, trailing "›".
- **Rows:** the kit's `.k-row` (label column 112 px, text, actions) is the one list row; action columns fixed in width so
  buttons align; one sub line at most.
- **States:** the kit's Waiting (breathing bars), Empty (one muted line, or nothing: EF-10) and Failed (alert icon,
  reason, inline Try again) are already one shape (`kit.tsx:253-285`); use them in the panel too.
- **Focus and motion:** keep `outline: 3px solid var(--focus); outline-offset: 2px` and the existing reduced-motion
  rules; durations from the web tokens `--dur-instant` (150 ms) and `--dur-fast` (250 ms).

## Screenshots

All under `<scratch>/ui-scan/ext-fable\`.
Naming: `d` = 1280x900, `p` = 390x844; `0-before` is the untouched page, `1-first` first sight, `2-more-default` More as
it opened, `3-more-<part>` each tab.

Caption on pages (210 files, `cap-<page>-<size>-<scheme>-<step>.png`):
- `cap-article-*` - plain English article, no AI (light and dark, both sizes)
- `cap-claims-*` - English article with the stand-in model: gist, claims, Ask box
- `cap-formcs-*` - Czech form, no AI
- `cap-form-*` - Czech form translated by the stand-in
- `cap-translate-*` - Czech article translated: the busiest strip and page
- `cap-autoservis-*` - old Czech garage site: contacts, duplicate rows, the blue Call button in dark
- `cap-shop-*`, `cap-video-*`, `cap-hlaseni-*`, `cap-actions-*` - product facts, chapters, a form with required fields, 7 things to do

States and features:
- `state-<size>-<scheme>-focus.png` - focus ring on a chip in the row
- `state-<size>-<scheme>-tour.png` - a tour at step 2
- `state-<size>-<scheme>-original.png` - Original showing, Back to Distill
- `ask-<size>-<scheme>-1-idle.png`, `-2-answer.png`, `-3-showme.png`, `-4-refused.png` - Ask this page
- `ask-nomodel-page.png`, `ask-nomodel-check.png`, `ask-nomodel-removed.png` - More with no model
- `translate-<size>-<scheme>-1-working.png`, `-2-done.png`, `-3-plain.png` - Translate and Plain
- `translate-failed-d.png`, `translate-failed-p.png`, `translate-failed-*-more.png` - a failed translation
- `formtranslate-d-1.png`, `formtranslate-p-1.png` - a translated form with the form counter
- `consent-<size>-0-before.png`, `consent-<size>-<scheme>-1-first.png`, `-2-settings.png` - cookie banner answered, Settings
- `explain-<size>-<scheme>-1-offer.png`, `-2-shown.png` - Explain on selected words

Extra checks:
- `e-contact-<size>-<scheme>.png` - Contact section, the Call / Write link colour
- `e-check-<scheme>-1-list.png`, `-2-consent.png`, `-3-verdicts.png`, `-4-page-marks.png` - the web check
- `e-sheet-full-check.png`, `e-sheet-full-settings.png`, `e-sheet-full-removed.png` - the phone sheet at full height
- `e-width-320-*.png`, `e-width-768-*.png`, `e-width-1920-*.png` - the strip at other widths
- `e-keyboard-d-more-focus.png`, `e-keyboard-p-more-focus.png` - More opened from the keyboard
- `e-links-note.png` - a link note on the page

Side panel (420x800; `-full` is the whole scroll height):
- `panel-<scheme>-article-read.png`, `-read-full.png` - Read, default look (Match this page; light run only, see note)
- `panel-<scheme>-article-read-distillstyle.png`, `-full.png` - Read in the Distill style
- `panel-<scheme>-article-read-320.png` - Read at 320 px
- `panel-<scheme>-menu.png`, `-menu-full.png` - the Menu drawer
- `panel-<scheme>-article-agent.png`, `panel-<scheme>-article-layout.png` (+ `-full`) - Agent, New layout
- `panel-<scheme>-form-landing.png`, `-form-step1.png`, `-form-step1-full.png`, `-form-step2.png`, `-form-tab-filled.png` - Fill a form, and the tab it fills
- `panel-<scheme>-guided-step1.png`, `-guided-step1-full.png` - the example guide
- `panel-<scheme>-browserpage.png`, `panel-<scheme>-access-needed.png` - the two "may not read" states

Note: the look is stored per profile, and my light run switched it to the Distill style before the dark run, so the
`panel-dark-*` shots are all in the Distill style. Match this page in dark was not captured.

Proof page:
- `proof-<size>-<scheme>-1-before.png`, `-2-done.png`, `-2-done-full.png`
