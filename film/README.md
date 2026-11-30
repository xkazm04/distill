# The demo film

The #BuildHybridAI submission film. It runs about 2:06, under the 3:00 limit.

It is made with the registry's live-system demo film method and kit (`ai-registry/skills/demo-film`):
- The voice is measured before anything is recorded.
- The capture drives the real product and checks every claim it shows.
- The cut is a command.

`film.json` is the one source for the lines, the beat order and each beat's capture.

## Structure

| Chapter | Beats | Picture |
|---|---|---|
| Open | intro, usecases, arch | Motion diagrams (`local/`): a cluttered page turned into only what matters, on a desktop and a phone; the five everyday jobs; the hybrid architecture (Firebase AI Logic, Gemini Nano on the device first, the cloud only when a task allows it, App Check, Remote Config, values kept on the device). |
| Demo | page, original, form, wizard, guide, letter | The real extension and web app: a Czech newsletter cleaned and translated in place on the device; the untouched original; a Czech form, "Guide me in English", answers typed into the Czech fields from the side panel; the example guide notice; a photographed letter read on the device. |
| Close | vision, ideal, end | The vision (every screen keeps a small model of its own) and the ideal architecture (shared guides checked by people, a cloud that asks first, values that stay with you), then the end card. |

## What is real, staged or added

| Layer | In the film |
|---|---|
| Real, live | Real Chrome 157 running the real Gemini Nano. The model is copied from the owner's Chrome into a film profile, so every "On this device" chip is the SDK's own answer. The extension is built from this commit. The web app is the hosted one (https://distill-hybrid-ai.web.app). The demo pages are the app's own `/demo/` pages. |
| Staged | The side panel is shown as Distill's side panel page laid beside the tab: the recorder opens `sidepanel.html?tabId=…` in its own window and joins the two pictures. Chrome's own side panel cannot be recorded by CDP. The recorder starts the caption from the service worker (the film build's hook, `npm run build:film`), and its manifest copy grants the demo site. A toolbar click gives a person the same access. The Czech letter is fictional (`docs/demo/letter.html`). |
| Shortened | Each beat's window is the hold that ends on its end state, so a long model wait is cut. The model's output is unedited. |
| Added by the film | The motion diagrams, the lower thirds, the end card and the music bed. |
| Not in the film, and why | The cloud fact check and the Layout view were cut on 2026-11-30. During the take, the cloud check answered "The AI is busy right now" (429 or 5xx) on every claim, and Layout on the device did not finish in 3 minutes. Both are in the product; the overview diagram names them. |

## Commands

```sh
npm run build:film -w @distill/extension                                 # the film build (real config + caption hook)
node <kit>/tools/narrate.mjs film                                        # narration (ElevenLabs, voice Eric), measured
node <kit>/tools/music.mjs film                                          # the music bed, sized to the holds
node film/capture/take.mjs <chrome-profile> [beat ...]                   # the take -> film/take/take.mp4 + take.json
node <kit>/tools/check.mjs film --balance sandwich
REMOTION_BROWSER_EXECUTABLE=<chrome-headless-shell> node <kit>/tools/render.mjs film --balance sandwich --out film/out/distill-demo.mp4
```

**The Chrome profile.** Use a folder of its own. Copy into it `OptGuideOnDeviceModel` and `Local State` from
`%LOCALAPPDATA%\Google\Chrome\User Data`. The recorder resets its `Default` profile on every take.

**Keys.** ElevenLabs comes from `ELEVENLABS_API_KEY`, or from `ELEVENLABS_ENV_FILE` pointing at a `.env`; the key is
never printed. `audio/`, `take/` and `out/` are generated and git-ignored.
