# Distill

**Only what matters on the page.**

Distill turns a cluttered web page, a form in a language you don't read, or an official letter into only the part you
need: a calm focus view, an English step-by-step wizard that fills in the original form, and a layout built for the
content (a comparison table, a checklist, a timeline). The AI runs on your device first with Gemini Nano through
**Firebase AI Logic hybrid inference** and reaches the cloud only when it has to. What you type into a form never
leaves your device.

> Built for #BuildHybridAI 2026 (Web / Chrome). Everything in this repository was written during the competition,
> starting 2026-11-17 (first commit `8002bc6`).

## Who it is for

People who face bureaucracy in a language or register that isn't theirs: immigrants filling in residence, tax and
benefits forms; older people reading dense official letters; anyone whose reading is slowed by clutter, jargon or
cognitive load.

## What it does

| Feature | What you get | Where the AI runs |
| --- | --- | --- |
| **Distill** | the page reduced to its content, at your reading level, one switch back to the original | on device; long documents in the cloud |
| **Wayfill** | a form in any language becomes an English wizard, one question at a time, and your answers are written back into the original fields in the format they expect | for a form in the [guide library](guides/README.md), steps a person checked against the official instructions (no AI); otherwise the wizard is built from the form's structure (device or cloud); your values stay on the device, always |
| **Read a letter** | photograph an official letter: what it says, the deadline, the amount, what to do, in your language | Gemini Nano reads the **photo** on your device (image input); the cloud only if you press "Send this photo to the cloud" for that letter |
| **Recast** | the page redrawn as the layout its content wants (comparison, checklist, steps, timeline, key facts) from a closed set of safe components | on device; large pages in the cloud |
| **Handrail** | your own agent (Claude Code, Antigravity CLI) can read the page and propose answers; nothing is written until you accept | the agent's own; Distill shares only what the page shows |
| **Envelope** (Android, preview) | the same letter reading as a native app, on Firebase AI Logic's Android hybrid SDK | on device first, cloud fallback; not part of this Web entry |

## Install

- **Web app**: nothing to install - open **https://distill-hybrid-ai.web.app** in Chrome. To run it locally:
  `npm install`, then `npm run dev -w @distill/web`.
- **Chrome extension**, two routes ([apps/extension/README.md](apps/extension/README.md)):
  - **Download** the on-device build from the [latest release](https://github.com/xkazm04/distill/releases/latest),
    unzip it, and Load unpacked in `chrome://extensions`. Its AI runs only on your device with Gemini Nano (Chrome 138+),
    or through your own agent (Claude Code or agy, set up with `npm run agent:setup`). It holds no credentials.
  - **Build it yourself** for the cloud fallback too: your own Firebase project and App Check debug token, then
    `npm run build -w @distill/extension`.

## How it uses Firebase

Every claim below links to the code that does it.

- **Firebase AI Logic, hybrid inference** - one door for every AI call, [`apps/web/src/ai.ts`](apps/web/src/ai.ts)
  (`run()`), routed by the engine's Sieve [`packages/engine/src/route.ts`](packages/engine/src/route.ts):
  - `PREFER_ON_DEVICE` for page and structure tasks (focus view, Recast, the form wizard, gist, translate, form words);
    `ONLY_ON_DEVICE` for any prompt that carries a person's own values (answer suggestions, checks, Ask), with no
    cloud configuration at all; `ONLY_IN_CLOUD` only for the web check, which needs Google Search grounding.
  - **Image input on device**: a letter photo is sent as an image part (`expectedInputs: text + image`); every other
    on-device session asks for text only, so a Chrome without multimodal input still runs text tasks on device.
  - **Streaming** (`generateContentStream`): the letter's summary, the extension's Ask answer and Wayfill's short
    answers appear as they are written; the finished answer still passes its validation door.
  - **Structured output** on both sides: `responseConstraint` on device, `responseJsonSchema` in the cloud.
  - **The model lifecycle runs through the SDK**: "Download the model" calls `initializeDeviceModel` with a progress
    bar, and the model state (`unavailable | downloadable | downloading | available`) is shown while it matters.
  - **Every result says where it ran**, from the SDK's `inferenceSource` ([`SourceChip`](apps/web/src/ui/chips.tsx)).
- **App Check** - reCAPTCHA Enterprise on the hosted app, a debug token for local builds, initialised before any AI
  call, with **limited-use tokens** for replay protection ([`apps/web/src/firebase.ts`](apps/web/src/firebase.ts)).
  The model card shows which App Check mode is active.
- **Authentication** - anonymous sign-in first; **link a Google account** later and keep everything (web: popup;
  extension: an offscreen document framing [`signin.html`](apps/web/signin.html), origins checked both ways).
- **Firestore** - settings, cached form guides (structure and wizard only, never values) and **"My form words"**, the
  form labels a person asked about with their plain explanation ([`apps/web/src/ui/data.ts`](apps/web/src/ui/data.ts)).
  [`firestore.rules`](firestore.rules): owner-only paths, key whitelists, types and size caps, proved in the emulator
  (`npm run test:rules`).
- **Remote Config**, live (`onConfigUpdate`): `inference_mode` and `cloud_model` (every AI call), `recast_kinds` (the
  layouts Recast may draw) and `prompt_version` (a cached form guide built under another version is rebuilt).
  Template: [`remoteconfig.template.json`](remoteconfig.template.json).

### Privacy, by construction

What you type into a form is a `values`-class prompt: it runs only on your device, and when no local model exists the
feature says so instead of falling back to the cloud. Cloud-eligible prompts take the form's structure, which has no
value field. A payload-privacy test guards this ([`packages/engine/test/privacy.test.ts`](packages/engine/test/privacy.test.ts)).

## Try it in three minutes (for judges)

1. Open **https://distill-hybrid-ai.web.app** in Chrome desktop 139+. For on-device AI, Chrome downloads Gemini Nano
   when you press **Download the model** (a few GB, once). For on-device photo reading, also turn on
   `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`.
2. **Read a letter**: choose a photo of any official letter. Watch the summary stream in, with the chip saying "On this
   device". Without the flag, Distill asks before it sends the photo to the cloud.
3. **A form in Czech** (demo card): the English wizard fills the original form. Press "What does this mean?" under a
   label, then "Save to my form words".
4. **A cluttered article** and **A pricing page**: the focus view and a Recast layout, each with its source chip.
5. Settings: the account line ("Anonymous" -> "Link your Google account") and the model card with the App Check mode.

## Built with coding agents and Firebase Agent Skills

Distill was built with Claude Code. The [Firebase Agent Skills](https://github.com/firebase/agent-skills)
(`claude plugin install firebase@firebase`) were used during the final day:

- `firebase-ai-logic-basics` -> App Check **replay protection** (`useLimitedUseAppCheckTokens`) added to `getAI`.
- `firebase-security-rules-auditor` -> its red-team checklist was run against `firestore.rules` before and after the
  `promptVersion` change (update bypass, authority source, storage abuse, type safety, ownership). Findings: no access
  or escalation holes; the remaining minor items (sizes inside list members, number of documents per person) are the
  ones the rules file already documents as needing App Check enforcement and a budget alert.
- Reading the installed SDK alongside the skill found that `@firebase/ai` asks for image input on every on-device
  session by default; Distill now asks for text only unless a photo is attached.

## Repository

```
packages/engine   pure TypeScript: page and form extraction, the routing policy, prompts, validation
apps/web          hosted web app (Firebase Hosting)
apps/extension    Chrome extension (side panel)
apps/android      Envelope, Kotlin + Jetpack Compose
tools/handrail    local MCP server + native messaging host
```

Run `npm install` then `npm run check`. Setup for Firebase and each app is documented in its folder.

## License

Apache-2.0.
