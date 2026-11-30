# Demo film

The demo film for the #BuildHybridAI submission: under 3 minutes, one question ("What does this ask of me, and by
when?"), 13 beats.

It is built **audio first**:
1. The narration was generated with ElevenLabs and measured before anything was recorded.
2. Each beat is recorded on its own.
3. One command lays the picture under the voice, holding each beat for its measured time.

`film.json` is the single source for the lines, the on-screen actions, the voice (Eric, chosen by audition) and the
timing.

| File | What it is |
|---|---|
| `film.json` | The script: per beat the scene, URL, actions, minimum settle time and narration line. |
| `narrate.mjs` | `audition` (five voices on one passage), `narrate` (all beats, re-made only when a line changes), `dry`. Durations come from ffprobe. |
| `compose.mjs` | Builds `out/distill-demo.mp4` from `out/video/<beat>.mp4` + `out/clips/<beat>.mp3`. A missing recording becomes a black card, so the cut always builds. |
| `letter.html`, `letter-photo.jpg` | The fictional Czech letter (the village and the people do not exist) used for the photo beat. |
| `out/` | Generated (git-ignored): `clips/` narration, `beat-sheet.md`, `timeline.json`, `parts/`, the final cut. |

```sh
ELEVENLABS_ENV_FILE=<path to a .env with ELEVENLABS_API_KEY> node docs/demo/narrate.mjs narrate   # after a line changes
node docs/demo/compose.mjs                                                                       # after recording
```

## Before recording

1. **Chrome window:**
   - Set it to 1920×1080 (or record a 16:9 region).
   - Use 100% zoom.
   - Hide the bookmarks bar (Ctrl+Shift+B).
   - Close other tabs.
   - Pin the Distill extension icon to the toolbar.
2. **Extension:** load the current build in `chrome://extensions` (reload `apps/extension/dist`).
3. **On-device model:**
   - Check that Gemini Nano is downloaded (`chrome://on-device-internals`).
   - Turn on the multimodal flag for the letter photo: `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`.
4. **Rehearse every beat once without recording.** Real model calls vary. Check that each picture shows what its line
   says:
   - On this device or In the cloud on the chip.
   - The guide marked draft.
   - The dropped count in Layout.
   - Check's consent and sources.

   If a beat does not show it, change the line in `film.json` and re-run `narrate`, which re-makes only that clip.
   Never let the narration claim what the picture does not show.
5. **Recorder:** Windows Snipping Tool, Record (Win+Shift+R, select the Chrome window region). It saves MP4s.

## Recording

1. Open `out/beat-sheet.md` on a second screen.
2. Record each beat as its own clip. Start the recording, then do the beat's actions at a calm pace.
3. Keep recording at least 2 s past the beat's hold time; compose trims it.
4. Save each clip as `docs/demo/out/video/<beat-id>.mp4`, e.g. `03-page.mp4`.
5. If a beat opens with a wait you want to skip, such as the model reading the photo, add an entry to `cuts.json`
   next to this file:

```json
{ "09-letter": { "start": 4.0 }, "08-check": { "start": 1.5, "speed": 1.5 } }
```

`start` skips that many seconds at the head of the clip; `speed` plays the clip faster.

Then run `node docs/demo/compose.mjs` and watch `out/distill-demo.mp4`. It must stay under 3:00; compose warns if it
is over.

## Beat order (see `out/beat-sheet.md` for times)

1. **01-hook:** the letter photo, the Czech parking form, the Czech newsletter (about 2 s each).
2. **02-intro:** Distill Home (https://distill-hybrid-ai.web.app/).
3. **03-page:** the extension on `/demo/caption-translate.html`: clean and translate in place, chip On this device.
4. **04-original:** Original returns the untouched page, then back to Distill.
5. **05-form:** the extension on `/demo/guided-form.html`: Guide me in English.
6. **06-wizard:** the side panel Fill: two answers land in the Czech fields.
7. **07-guide:** the guide notice: draft.
8. **08-check:** `/demo/caption-claims.html`: More, Check, consent, one verdict with sources, In the cloud.
9. **09-letter:** web Home, Photo of a letter, `letter-photo.jpg`: deadline, amount, what to do, On this device.
10. **10-ask:** Ask about this letter: "How can I pay?" (streams).
11. **11-layout:** the pricing example, Layout: cards plus the left-out count.
12. **12-stack:** the sidebar "Where results are made": model state, App Check.
13. **13-close:** Home, end card with the URL and the repo.

## YouTube description (draft)

> Distill turns any page, foreign-language form or official letter into only what matters, with Gemini Nano on your
> device first through Firebase AI Logic hybrid inference. Your typed answers never leave the device; every result
> says where it ran.
>
> Try it: https://distill-hybrid-ai.web.app · Code: https://github.com/xkazm04/distill
>
> Recorded on the live app and extension in Chrome. Waits for the model are shortened in the edit. The Czech letter is
> fictional. Narration: ElevenLabs synthetic voice.
