# Overview

Distill turns any web page, foreign-language form or official letter into only what matters. It runs Gemini on your
own device first, through Firebase AI Logic hybrid inference, and every result says where it ran.

- Live web app: https://distill-hybrid-ai.web.app
- Code (Apache-2.0): https://github.com/xkazm04/distill
- Platform: Web (a web app plus a Chrome extension built on the same engine)

## Inspiration

Imagine moving to a new country and finding a letter from the town hall in your mailbox. Then come the parking permit
form and the village newsletter, all in a language you don't read. You are left with two questions: what does this ask
of me, and by when?

The web makes this worse. Pages are written for whoever published them, not for whoever reads them. Banners, cookie
bars and ads bury the one sentence that matters.

The obvious fix is to paste everything into a cloud chatbot. But the documents that matter most are full of your name,
your address and your ID numbers. We wanted an assistant that reads all of it while your own details never leave your
device. On-device Gemini Nano, used through Firebase AI Logic's hybrid inference, made that possible in the browser.

## What it does

One engine powers several everyday jobs, each with a chip that says where the work ran (on this device or in the cloud):

- **Read.** One click on a cluttered page leaves only the content. Distill can also translate the page in place into
  your language, or rewrite it in plain words. The original page is never lost: one control always brings back the
  untouched page.
- **Ask.** Ask a page a question. The answer comes only from the page's own text, runs on the device, and "Show me"
  highlights the sentence it came from. Your question is never sent to the cloud.
- **Fill.** A foreign form becomes an English step-by-step wizard in a side panel. Each answer is typed into the real
  field of the original form. Your answers stay on the device; a cloud prompt only ever sees the form's structure,
  never its values. Forms with a guide from the guide library use steps written in advance, and only a named person
  can mark a guide as checked against the official instructions.
- **Check.** Distill finds the claims in a story worth checking. After you agree, it checks them in the cloud with
  Google Search grounding and shows the sources.
- **Layout.** A long page becomes a clear layout built only from a closed set of components. Whatever the model
  invents outside that set is dropped, and the dropped count is shown on screen.
- **Letter.** Take a photo of a paper letter, and Gemini Nano reads the image on the device: who sent it, the
  deadline, the amount due and what to do. The answer streams in as it is read. If the device can't read images, the
  photo goes to the cloud only after you say yes.
- **Shop pages and more.** Distill gathers a product's price, stock, delivery and returns into one line, with "Show me
  the price". It also turns dates and deadlines into a to-do list and offers short guided tours of a page.

## How we built it

- **One engine, one contract.** A TypeScript engine (`packages/engine`) holds the wire contract that the web app, the
  Chrome extension and an agent bridge share. The bridge, Handrail, lets an AI agent propose form answers that a person
  must confirm before any field changes.
- **Firebase AI Logic hybrid inference.** Every AI task goes through one router. It picks `prefer_on_device`,
  `only_on_device` or `only_in_cloud` for each task by its privacy class. A task that carries a person's typed values is
  always `only_on_device` and has no cloud fallback; if the device has no model, the feature says so. The
  `inferenceSource` from the SDK response drives the "On this device" / "In the cloud" chip on every result.
- **Hybrid capabilities used:**
  - On-device image input (the letter photo).
  - Streaming answers (Ask and the letter).
  - Structured output, using `responseConstraint` on the device and a JSON schema in the cloud.
  - The SDK's own model download, `initializeDeviceModel`, with progress shown.
  - Google Search grounding for cloud fact checks.
- **One validation door.** Model output is untrusted. Every generated layout and form wizard passes a single
  validation step: a closed vocabulary, no HTML, and unknown parts dropped and counted. If nothing valid comes back,
  Distill falls back to the plain reading view.
- **Firebase around it:**
  - App Check with reCAPTCHA Enterprise guards every AI call.
  - Remote Config steers the inference mode, the cloud model, the layout vocabulary and the prompt version, in real
    time.
  - Auth signs people in anonymously, and they can link a Google account later.
  - Firestore keeps settings, a shared form-guide library and saved form words, and never a person's values. Security
    rules enforce this.
  - Hosting serves the web app.
- **Built with agents.** We used Claude Code throughout, with Firebase Agent Skills for the AI Logic and security-rules
  reviews. Implementation agents worked in parallel git worktrees, and every change passed one gate: typecheck, about
  1,800 unit tests, a guide check, a secret scan, a design-token check and a CSP check. The Chrome extension also has an
  end-to-end suite of about 190 tests in real Chromium.
- **The demo film is a build artifact.** The film was made with a script:
  - the narration was generated with ElevenLabs and measured before anything was recorded;
  - a Playwright recorder drove the real extension and the live web app in Chrome with the real Gemini Nano, checking
    every claim the narration makes while recording;
  - Remotion assembled the cut.

## Challenges we ran into

- **Keeping a person's values on the device while still using the cloud.** We split every prompt into classes: a
  form's structure may go to the cloud, its values never do. A payload-privacy test fails the build if a value ever
  reaches a cloud prompt.
- **Small-model reliability.** Gemini Nano is fast and private, but smaller. Structured output, a closed component
  vocabulary and one validation door turned untrusted model output into something safe to put on screen. On images, it
  once read the date "31. 3." as "3. 3.", which is why every letter result tells people to check the dates and amounts
  against the letter.
- **Working inside other people's pages.** The extension changes a live page without breaking it: translating in
  place, cleaning, and drawing notes and marks. It must always be able to bring back the untouched original, and it
  must hold up on dark pages, phones and keyboard-only use.
- **Saying where it ran, honestly.** The chip comes from the SDK's own response, never from a guess. While a model is
  downloading, or missing, the app says so instead of quietly falling back.
- **The one-model-at-a-time reality.** The on-device model handles one session at a time. Background tasks across
  open tabs compete for it, so we had to schedule work and close finished work.

## Accomplishments that we're proud of

- A hybrid AI app where privacy is enforced by the router and by tests, not just promised: values-class tasks cannot
  reach the cloud.
- Every AI result in the product shows where it ran.
- On-device multimodal input in the browser: a photographed official letter is read with no upload.
- Form filling that works on the real form: English questions, with answers typed into the original Czech fields.
- A guide library with an honest review rule: an AI can draft a guide, but only a named person can mark it checked.
- A UI that went through a full design pass: one design system, quieter screens, accessible keyboard paths and dark
  mode, on both the web app and the extension.
- The demo film is reproducible: if the product changes, one command re-records and re-renders it.

## What we learned

- Hybrid inference is a product decision for each task, not a global switch. The right default is different for a
  page summary, a fact check and a person's form answers.
- Small on-device models do well when their output is constrained and validated. Freedom is what breaks them.
- Being transparent about where AI ran builds trust only when it comes from the SDK's own answer. People notice when a
  label is decorative.
- Firebase's surrounding services (App Check, Remote Config, Auth, Firestore rules) turn a prototype into something you
  can run safely in public.
- Recording a demo by driving the real product is a test of its own. It found real issues: model contention between
  tabs, misread dates and a cloud quota limit.

## What's next for Distill

- **Every screen with its own small model.** The vision is that every device you read on (desktop, laptop, tablet,
  phone, car screen) keeps a small model of its own. Pages arrive as they are, and your device decides what matters,
  protects what's private and fits it to the screen in your hand.
- **A shared guide library checked by people.** Reviewed guides for real official forms, starting with Czech forms for
  newcomers, shared with everyone, with each guide's reviewer named.
- **A cloud that adds only what a device can't know, and asks first.** We want more grounded checks, and we will
  harden the cloud path against quota limits: during recording, the cloud fact check hit them.
- **Android.** The Envelope app for photographed letters already uses Firebase AI Logic's on-device and cloud hybrid
  on Android; next is putting it on real devices.
- **Agents with a person in the loop.** Handrail lets an AI agent propose answers on a form while the person confirms
  every write.

# Explain how your project meets the main technology requirement.

Distill's AI runs through **Firebase AI Logic** with **hybrid inference** (the `firebase/ai` SDK, `getGenerativeModel`
with an inference mode):

- **On device first.** Page tasks use `prefer_on_device`: reading, translating, finding claims, building a layout,
  reading a letter photo and answering questions. They run on Gemini Nano in Chrome when the model is available and
  fall back to Gemini in the cloud only when the task allows it.
- **Device only, by law.** Tasks that carry a person's typed values (form answers, the autofill profile) are routed
  `only_on_device` with no cloud fallback. A payload-privacy test guards this.
- **Cloud only where it adds something.** Fact checks run `only_in_cloud` with Google Search grounding, and only after
  the person agrees. Only the sentence, the page's title and its address are sent.
- **Where it ran is shown from the SDK.** Every result shows the SDK response's `inferenceSource` as an "On this
  device" or "In the cloud" chip. The model's state (`unavailable`, `downloadable`, `downloading`, `available`) is shown
  while it matters, and the download goes through the SDK's `initializeDeviceModel`.
- **Hybrid features in use:**
  - on-device image input (letter photos);
  - streaming (`generateContentStream`) for Ask and the letter;
  - structured output (`responseConstraint` on the device, a response JSON schema in the cloud);
  - Google Search grounding in the cloud.
- **Supporting Firebase services:**
  - **App Check** (reCAPTCHA Enterprise) is initialized before AI Logic and guards every call.
  - **Remote Config** sets the inference mode, the cloud model, the layout vocabulary and the prompt version, with
    real-time updates.
  - **Authentication**: anonymous sign-in, with an optional Google link.
  - **Cloud Firestore** holds settings, the shared form-guide library and saved form words, and never a person's values.
    Its security rules enforce this.
  - **Firebase Hosting** serves https://distill-hybrid-ai.web.app.
