# Tiger backlog

## Kept, not chosen

- **L3 Ground AI steps in the PDF's own printed instructions** (P09, P02, P20) - 2026-11-25-wayfill. Peers 4-5/10; on-device quota and relevance not measured.
- **P15 Two change-of-address notices from one move** - needs reviewed field mappings first.
- **P21 VZP conditional representative section** - needs a reviewed VZP guide first.
- **Review mode inside Wayfill with attestation export** (P01 part 2) - L; the guides:review sheet covers review today.

## Found while building (2026-11-25-wayfill)

- `readForm` (guide:new for web forms): happy-dom stops at `<style>` inside inline SVG - fixed only in readInstructions.
- A model wizard that omits an optional field gives it no step; add basic steps and an "AI covered N of M" count (P05 part 3).
- Radio group `aria-labelledby` points at a missing id (Wayfill FieldInput).
- Comma-list encoding cannot represent option values containing commas.
- `extractPage` returns ipc.gov.cz as one block (site form makes it look like a form page).
- "Put into Czech": detector call per keystroke (debounce); translator note repeats per eligible field (once per step?).
- L2 real-hardware check: Translator quality on a 50-term corridor glossary (en->cs, uk->cs), gesture rule for pack download.
- L1: a person checks `packages/engine/test/fixtures/papers-concepts.json` (20/116 fields mapped; OP/pasu/povolení -> passport number is a judgement call).
- CLAUDE.md guide-review paragraph: mention per-language sign-off (`reviewedLangs`) and `reviewedText` - owner's call.
- Next real step outside code: a Czech-reading person runs `npm run guides:review -- cz/oznameni-zmen` and signs off the first guide.

## Found by the hackathon spark (2026-11-29)

- **e2e `caption-translate.spec.ts:28` fails on master (also at cf8dc9d, before the spark).** The demo form's intro line
  "Napište nám připomínku" is read as a page error message and goes through translateErrors (`[EN-ERR]`), so the first
  sight adds "2 error messages translated on this device" and `#comment p` reads `[EN-ERR] ...`. A misclassification
  in error detection (looksLikeError / readErrors on that page), not a stale test: fix the detector, not the pattern.
- The extension's Google link is unit-tested only; the hosted sign-in page opens its popup from a postMessage, not a
  click inside the frame. Check it once in real Chrome with the extension loaded.

## Found by forging the registry subjects (2026-11-30)

Deviations recorded when the device-first-hybrid-inference and page-transforming-extension subjects were reconciled
against this repo (ai-registry, branch forge/hybrid-inference-and-page-extension). The standard stays; these are ours.

- **Device only is a request.** With no on-device engine in the browser, the SDK may send even `only_on_device` to the
  cloud (`apps/web/src/ai.ts:239`). A values task must check for the engine itself and carry no cloud configuration.
- **The letter photo is classed `page`** (`packages/engine/src/route.ts:7`). Its privacy rests on the one screen that
  always passes `place`. A person's own records deserve their own class.
- **Busy failures are not grouped.** Each claim shows its own busy failure and Try again, and automatic checks keep
  spending quota. The film's take saw every claim fail with 429/5xx.
- **Nothing shares the on-device session.** Background work in several open tabs held the single session; later tasks
  hung for minutes during the film's take.
- **Translation sends inline code.** The skip list has `pre`, but not `code`, `kbd`, `samp` or `var`.
- **Restore failures reach the strip as plain error text** (`content.ts:192`). The strip can show them but not act on
  them.
- **`check-dist` checks only one test hook** (`scripts/check-dist.mjs:26`). The other hooks and the stand-in model's
  key are absent today only because the build mode strips them.
- **`use_dynamic_url` is still off.** A page can detect the extension; `docs/caption.md` already lists this as open.
- **Remaining for the film:** the on-device Layout did not finish within 3 minutes on the pricing demo.
