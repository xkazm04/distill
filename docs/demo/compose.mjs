#!/usr/bin/env node
// Assembles the demo film from one screen recording per beat and the measured narration (audio first: the picture
// is held for each beat's measured hold, never cut faster than the voice).
//
//   node docs/demo/compose.mjs            -> docs/demo/out/distill-demo.mp4
//
// Inputs:
//   out/clips/<beat>.mp3        narration (narrate.mjs), durations in out/timeline.json
//   out/video/<beat>.(mp4|mkv|mov|webm)  one recording per beat (any length; OBS or the Windows Snipping Tool)
//   cuts.json (optional, beside this file): { "<beat>": { "start": 2.5, "speed": 1.0 } }
//       start = seconds to skip at the head of the recording (e.g. waiting for a model);
//       speed > 1 plays the recording faster (a wait shown sped up). A cut wait is said in the video description.
// A recording shorter than its hold freezes on its last frame; a missing recording becomes a titled black card,
// and the run says which beats are missing.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "out");
const film = JSON.parse(readFileSync(join(here, "film.json"), "utf8"));
const timeline = JSON.parse(readFileSync(join(out, "timeline.json"), "utf8"));
const cuts = existsSync(join(here, "cuts.json")) ? JSON.parse(readFileSync(join(here, "cuts.json"), "utf8")) : {};
const W = 1920, H = 1080, FPS = 30;
const parts = join(out, "parts");
mkdirSync(parts, { recursive: true });

const ff = (args) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "inherit" });
const findVideo = (id) => ["mp4", "mkv", "mov", "webm"].map((e) => join(out, "video", `${id}.${e}`)).find(existsSync);

const missing = [];
const list = [];
for (const row of timeline.rows) {
  if (!row.measured) throw new Error(`${row.id} is not measured: run narrate.mjs narrate first.`);
  const hold = row.hold_s;
  const audio = join(out, "clips", `${row.id}.mp3`);
  const part = join(parts, `${row.id}.mp4`);
  const video = findVideo(row.id);
  const cut = cuts[row.id] ?? {};
  const fit = `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=black,fps=${FPS},format=yuv420p`;
  // The voice starts with the beat's actions; the breath is silence at the tail.
  const voice = `[1:a]apad,atrim=0:${hold},asetpts=PTS-STARTPTS,aresample=48000[a]`;
  if (video) {
    const speed = cut.speed ?? 1;
    const v = `[0:v]setpts=(PTS-STARTPTS)/${speed},${fit},tpad=stop_mode=clone:stop_duration=${hold},trim=0:${hold},setpts=PTS-STARTPTS[v]`;
    ff(["-ss", String(cut.start ?? 0), "-i", video, "-i", audio, "-filter_complex", `${v};${voice}`, "-map", "[v]", "-map", "[a]",
      "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-c:a", "aac", "-b:a", "192k", "-t", String(hold), part]);
  } else {
    missing.push(row.id);
    const title = row.id.replace(/'/g, "");
    ff(["-f", "lavfi", "-i", `color=c=black:s=${W}x${H}:r=${FPS}:d=${hold}`, "-i", audio, "-filter_complex",
      `[0:v]drawtext=text='${title} (no recording yet)':fontcolor=white:fontsize=48:x=(w-text_w)/2:y=(h-text_h)/2,format=yuv420p[v];${voice}`,
      "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-crf", "18", "-c:a", "aac", "-b:a", "192k", "-t", String(hold), part]);
  }
  list.push(`file '${part.replace(/\\/g, "/")}'`);
}
writeFileSync(join(parts, "list.txt"), list.join("\n"));
const final = join(out, "distill-demo.mp4");
ff(["-f", "concat", "-safe", "0", "-i", join(parts, "list.txt"), "-c:v", "copy", "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-c:a", "aac", "-b:a", "192k", final]);
const dur = Number.parseFloat(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", final], { encoding: "utf8" }));
console.log(`${final}  ${Math.floor(dur / 60)}:${String(Math.round(dur % 60)).padStart(2, "0")}${dur > 180 ? "  OVER 3:00" : ""}`);
if (missing.length) console.log(`No recording yet for: ${missing.join(", ")} (black cards in the cut).`);
console.log(`Beats: ${film.beats.length}.`);
