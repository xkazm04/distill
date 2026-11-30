#!/usr/bin/env node
// Narration for the demo film (docs/demo/film.json is the single source: lines, voice, timing).
// Audio first: the voice is generated and MEASURED before anything is recorded, and the picture is paced to it.
//
//   node docs/demo/narrate.mjs audition            five voices on one passage of the real lines -> out/audition/
//   node docs/demo/narrate.mjs narrate [beat-id…]  every beat (or the named ones) with film.json's voice -> out/clips/
//   node docs/demo/narrate.mjs dry                 price and pace the film without spending (marked as estimates)
//
// The key comes from ELEVENLABS_API_KEY in the environment, or from the file named by ELEVENLABS_ENV_FILE.
// A clip is re-made only when its line or voice settings change (a hash beside it proves which line it speaks).
// Durations come from ffprobe on the rendered clip; an estimate is never written as a measurement.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const film = JSON.parse(readFileSync(join(here, "film.json"), "utf8"));
const out = join(here, "out");
const mode = process.argv[2] ?? "dry";
const only = process.argv.slice(3);

// Five registers (warm, plain, smooth, relaxed, clear) for the audition; see the registry's narrator-chosen-by-audition.
const AUDITION = [
  { id: "Xb7hH8MSUJpSbSDYk0k2", name: "alice-clear-educator-british" },
  { id: "XrExE9yKIg1WjnnlVkGX", name: "matilda-knowledgeable-american" },
  { id: "cjVigY5qzO86Huf0OWal", name: "eric-smooth-trustworthy" },
  { id: "SAz9YHcvj6GT2YYXdXww", name: "river-relaxed-neutral" },
  { id: "JBFqnCBsd6RMkjVDRZzb", name: "george-warm-storyteller-british" },
];
const PASSAGE_BEATS = ["01-hook", "06-wizard", "08-check", "13-close"];

function key() {
  if (process.env.ELEVENLABS_API_KEY) return process.env.ELEVENLABS_API_KEY.trim();
  const file = process.env.ELEVENLABS_ENV_FILE;
  if (file && existsSync(file)) {
    const line = readFileSync(file, "utf8").split(/\r?\n/).find((l) => l.startsWith("ELEVENLABS_API_KEY="));
    if (line) return line.slice("ELEVENLABS_API_KEY=".length).trim().replace(/^"|"$/g, "");
  }
  throw new Error("No ELEVENLABS_API_KEY (set it, or ELEVENLABS_ENV_FILE to a .env file that has it).");
}

async function speak(text, voice, file) {
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice.voice_id}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": key(), "content-type": "application/json", accept: "audio/mpeg" },
    body: JSON.stringify({
      text,
      model_id: voice.model_id,
      voice_settings: { stability: voice.stability, similarity_boost: voice.similarity_boost, style: voice.style, speed: voice.speed, use_speaker_boost: true },
    }),
  });
  if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${(await res.text()).slice(0, 300)}`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}

function measureMs(file) {
  const s = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file], { encoding: "utf8" });
  const sec = Number.parseFloat(s.trim());
  if (!Number.isFinite(sec)) throw new Error(`ffprobe gave no duration for ${file}`);
  return Math.round(sec * 1000);
}

const words = (line) => line.split(/\s+/).filter(Boolean).length;
const estimateMs = (line) => Math.round((words(line) / film.words_per_second) * 1000);
const hashOf = (beat, voice) => createHash("sha256").update(JSON.stringify([beat.line, voice])).digest("hex").slice(0, 16);

/** The beat sheet: every beat's hold = max(clip, settle) + breath, from the moment its actions start. */
function sheet(durations, estimated) {
  let at = 0;
  const rows = film.beats.map((b) => {
    const clip = durations[b.id] ?? estimateMs(b.line);
    const hold = Math.max(clip, b.settle_ms) + film.breath_ms;
    const row = { id: b.id, start_s: +(at / 1000).toFixed(1), clip_s: +(clip / 1000).toFixed(1), hold_s: +(hold / 1000).toFixed(1), measured: !estimated.has(b.id) && durations[b.id] !== undefined };
    at += hold;
    return row;
  });
  return { rows, total_s: +(at / 1000).toFixed(1) };
}

function writeSheet(durations, estimated) {
  const { rows, total_s } = sheet(durations, estimated);
  const unmeasured = rows.filter((r) => !r.measured).map((r) => r.id);
  const md = [
    `# Beat sheet - ${film.title}`,
    "",
    `Total ${Math.floor(total_s / 60)}:${String(Math.round(total_s % 60)).padStart(2, "0")} (${total_s} s). ${unmeasured.length ? `Estimated, not measured: ${unmeasured.join(", ")}.` : "Every beat measured from its clip."}`,
    "Hold each beat for its hold time, counted from the moment its first action starts.",
    "",
    "| Start | Beat | Hold | Clip | Do on screen | Narration |",
    "|---|---|---|---|---|---|",
    ...rows.map((r) => {
      const b = film.beats.find((x) => x.id === r.id);
      return `| ${r.start_s}s | ${r.id} | ${r.hold_s}s | ${r.clip_s}s${r.measured ? "" : " (est.)"} | ${b.actions} | ${b.line} |`;
    }),
    "",
  ].join("\n");
  writeFileSync(join(out, "beat-sheet.md"), md);
  writeFileSync(join(out, "timeline.json"), JSON.stringify({ rows, total_s, unmeasured }, null, 2));
  console.log(md);
}

mkdirSync(out, { recursive: true });

if (mode === "audition") {
  const passage = PASSAGE_BEATS.map((id) => film.beats.find((b) => b.id === id).line).join(" ");
  console.log(`Audition passage: ${passage.length} characters x ${AUDITION.length} voices.`);
  for (const v of AUDITION) {
    const file = join(out, "audition", `${v.name}.mp3`);
    if (existsSync(file)) { console.log(`have ${file}`); continue; }
    await speak(passage, { ...film.voice, voice_id: v.id }, file);
    console.log(`${file}  ${(measureMs(file) / 1000).toFixed(1)} s`);
  }
} else if (mode === "narrate") {
  if (!film.voice.voice_id) throw new Error("film.json voice.voice_id is empty: choose the narrator from the audition first.");
  const manifestFile = join(out, "clips", "manifest.json");
  const manifest = existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, "utf8")) : {};
  const durations = {};
  let spent = 0;
  for (const b of film.beats) {
    const file = join(out, "clips", `${b.id}.mp3`);
    const h = hashOf(b, film.voice);
    if ((only.length === 0 || only.includes(b.id)) && (!existsSync(file) || manifest[b.id] !== h)) {
      await speak(b.line, film.voice, file);
      manifest[b.id] = h;
      spent += b.line.length;
      console.log(`made ${b.id}`);
    }
    if (existsSync(file) && manifest[b.id] === h) durations[b.id] = measureMs(file);
  }
  writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
  writeFileSync(join(out, "clips", "durations.json"), JSON.stringify(durations, null, 2));
  console.log(`Synthesised ${spent} characters.`);
  writeSheet(durations, new Set());
} else {
  const chars = film.beats.reduce((n, b) => n + b.line.length, 0);
  console.log(`Dry run: ${film.beats.length} beats, ${chars} characters, nothing synthesised.`);
  writeSheet({}, new Set(film.beats.map((b) => b.id)));
}
