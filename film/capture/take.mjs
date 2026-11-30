#!/usr/bin/env node
// The demo film's capture adapter (the demo-film kit's consumer side): drives the REAL product beat by beat and
// records it, then writes film/take/take.mp4 and film/take/take.json (the kit's Take).
//
//   node film/capture/take.mjs <chrome-profile-dir> [beat-id ...]
//
// - Real Chrome (channel "chrome") with the on-device model copied into the film profile (OptGuideOnDeviceModel and
//   Local State from the person's Chrome), so every "on this device" in the film is Gemini Nano, not a stand-in.
// - The extension is the film build (`npm run build:film -w @distill/extension`: the real config, plus the hook that
//   starts the caption the way the toolbar icon does, since a recorder cannot click the toolbar).
// - The web beats run on the hosted app (https://distill-hybrid-ai.web.app).
// - Each beat is recorded by CDP screencast (jpeg 92) from just before its action until its end state is on screen
//   plus a linger; its window is the hold that ENDS there (the result is always seen, a long model wait is cut).
// - The recorder asserts what the narration claims (the chip says on this device, the answer landed in the Czech
//   field, the guide says draft, a verdict came back from the cloud ...). A failed assertion is recorded in the beat's
//   `error` and the take carries on; the run exits 1 at the end, naming every failed beat.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const here = dirname(fileURLToPath(import.meta.url));
const FILM = resolve(here, "..");
const ROOT = resolve(FILM, "..");
const EXT = join(ROOT, "apps/extension/dist-film");
const SITE = "https://distill-hybrid-ai.web.app";
const LETTER = join(ROOT, "docs/demo/letter-photo.jpg");
const profile = process.argv[2];
const only = process.argv.slice(3);
if (!profile) throw new Error("usage: take.mjs <chrome-profile-dir> [beat ...]");
if (!existsSync(join(EXT, "manifest.json"))) throw new Error("No film build: npm run build:film -w @distill/extension");

const film = JSON.parse(readFileSync(join(FILM, "film.json"), "utf8"));
const manifest = JSON.parse(readFileSync(join(FILM, "audio/manifest.json"), "utf8"));
const holdOf = (b) => Math.max(manifest.clips[b.id]?.ms ?? Math.round((b.line.length / 15) * 1000), b.settleMs) + film.breathMs;
const RAW = join(FILM, "take/raw");
const SEG = join(FILM, "take/seg");
mkdirSync(RAW, { recursive: true });
mkdirSync(SEG, { recursive: true });
const LINGER = 2200;
const W = 1920, H = 1080, PANEL = 480;

const ff = (args) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: ["ignore", "inherit", "inherit"] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// ---- the browser ------------------------------------------------------------------------------------------------
// A fresh browser profile per take (the model files at the profile's top level stay): no answers left from a rehearsal.
rmSync(join(profile, "Default"), { recursive: true, force: true });
const ctx = await chromium.launchPersistentContext(profile, {
  channel: "chrome",
  headless: false,
  viewport: { width: W, height: H },
  ignoreDefaultArgs: true,
  args: [
    `--user-data-dir=${profile}`, "--remote-debugging-pipe", "--enable-unsafe-extension-debugging", "--no-first-run",
    "--no-default-browser-check", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-background-timer-throttling", "--disable-ipc-flooding-protection", "--window-position=-2400,0", "--window-size=1940,1200", "--hide-scrollbars", "--lang=en-US",
    "--enable-features=OptimizationGuideOnDeviceModel:BypassPerfRequirement/true,PromptAPIForGeminiNano,PromptAPIForGeminiNanoMultimodalInput",
    "about:blank",
  ],
});
// A copy of the film build whose manifest grants the demo site, which is what the toolbar click's activeTab grant
// gives a person (the recorder starts the caption from the service worker, so no click grants it).
const EXT_RUN = join(FILM, "take/ext");
rmSync(EXT_RUN, { recursive: true, force: true });
cpSync(EXT, EXT_RUN, { recursive: true });
const mf = JSON.parse(readFileSync(join(EXT_RUN, "manifest.json"), "utf8"));
mf.host_permissions = [`${SITE}/*`];
writeFileSync(join(EXT_RUN, "manifest.json"), JSON.stringify(mf, null, 2));
const bs = await ctx.browser().newBrowserCDPSession();
const { id: extId } = await bs.send("Extensions.loadUnpacked", { path: EXT_RUN });
let worker = ctx.serviceWorkers().find((w) => w.url().includes(extId));
for (let i = 0; !worker && i < 50; i++) { await sleep(200); worker = ctx.serviceWorkers().find((w) => w.url().includes(extId)); }
if (!worker) throw new Error("the extension's service worker never started");
log("extension", extId);

async function tabIdOf(url) {
  // Without the tabs permission a tab's url is hidden; the page was just brought to the front, so it is the active one.
  return worker.evaluate(async (u) => {
    const tabs = await chrome.tabs.query({});
    const byUrl = tabs.find((t) => t.url === u)?.id;
    if (byUrl !== undefined) return byUrl;
    const active = tabs.filter((t) => t.active);
    return active.length === 1 ? active[0].id : undefined;
  }, url);
}
async function openTab(url, size = { width: W, height: H }) {
  const page = await ctx.newPage();
  await page.setViewportSize(size);
  await page.goto(url, { waitUntil: "load" });
  await page.bringToFront();
  let id;
  for (let i = 0; i < 20 && id === undefined; i++) { id = await tabIdOf(page.url()); if (id === undefined) await sleep(150); }
  return { page, id };
}
async function startCaption(tabId) {
  return worker.evaluate(async (id) => globalThis.__distillCaption.start(id), tabId);
}
async function captionFrame(page, timeout = 20000) {
  const t = Date.now();
  for (;;) {
    const f = page.frames().find((fr) => fr.url().includes("/caption.html"));
    if (f) { await f.waitForLoadState("domcontentloaded"); return f; }
    if (Date.now() - t > timeout) throw new Error("the caption frame never appeared");
    await sleep(100);
  }
}

// ---- the recorder: CDP screencast, frames with their own timestamps ----------------------------------------------
class Recorder {
  /** source "poll": screenshots only (true even while the model holds the GPU); "cast": the screencast only (smooth
   *  typing). One source per beat: mixing them flickers, since the two can disagree for a frame. */
  constructor(page, name, { source = "poll" } = {}) { this.page = page; this.name = name; this.frames = []; this.dir = join(RAW, name); this.source = source; }
  async start() {
    rmSync(this.dir, { recursive: true, force: true });
    mkdirSync(this.dir, { recursive: true });
    this.s = await this.page.context().newCDPSession(this.page);
    this.s.on("Page.screencastFrame", async (e) => {
      const file = join(this.dir, `${String(this.frames.length).padStart(5, "0")}.jpg`);
      writeFileSync(file, Buffer.from(e.data, "base64"));
      this.frames.push({ t: Date.now(), file }); // arrival time: the frame metadata clock is not the wall clock
      await this.s.send("Page.screencastFrameAck", { sessionId: e.sessionId }).catch(() => undefined);
    });
    const vp = this.page.viewportSize();
    this.vp = vp; // the size while recording (a later beat may resize the page before the cut is made)
    await this.s.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: vp.width, maxHeight: vp.height, everyNthFrame: 1 });
    // A still page sends no frames; a 1 px nudge makes the first one arrive at once.
    await this.page.evaluate(() => { document.documentElement.style.outline = "0px solid transparent"; }).catch(() => undefined);
    for (let i = 0; i < 30 && this.frames.length === 0; i++) await sleep(50);
    this.startedAt = Date.now();
    // The screencast stalls while the on-device model holds the GPU; a screenshot every 300 ms keeps the picture
    // current (and forces a paint). Both kinds of frame go on one timeline, by arrival time.
    this.polling = true;
    this.poll = (async () => {
      while (this.polling) {
        const t = Date.now();
        const buf = await this.page.screenshot({ type: "jpeg", quality: 90, timeout: 2000 }).catch(() => null);
        if (buf && this.polling) {
          const file = join(this.dir, `p${String(this.frames.length).padStart(5, "0")}.jpg`);
          writeFileSync(file, buf);
          this.frames.push({ t, file });
        }
        await sleep(Math.max(0, 300 - (Date.now() - t)));
      }
    })();
  }
  async stop() { this.polling = false; await this.poll?.catch(() => undefined); this.frames.sort((a, b) => a.t - b.t); await this.s.send("Page.stopScreencast").catch(() => undefined); await this.s.detach().catch(() => undefined); this.stoppedAt = Date.now(); }
  /** Renders [fromMs, fromMs + durMs] (wall-clock epoch ms) to an mp4 of the page's size at 30 fps. */
  render(fromMs, durMs, out) {
    // pollOnly: the screencast's frames go stale while the on-device model holds the GPU, so only screenshots count.
    const fr = this.frames.filter((f) => /^p\d+\.jpg$/.test(basename(f.file)) === (this.source === "poll"));
    if (fr.length === 0) throw new Error(`${this.name}: no frames recorded`);
    const end = fromMs + durMs;
    let i = 0;
    while (i + 1 < fr.length && fr[i + 1].t <= fromMs) i++;
    const lines = ["ffconcat version 1.0"];
    let at = fromMs;
    for (; i < fr.length && at < end; i++) {
      const next = Math.min(i + 1 < fr.length ? fr[i + 1].t : end, end);
      const d = Math.max(0, next - Math.max(at, fr[i].t < at ? at : fr[i].t));
      if (d <= 0) continue;
      lines.push(`file '${fr[i].file.replace(/\\/g, "/")}'`, `duration ${(d / 1000).toFixed(4)}`);
      at = next;
    }
    lines.push(`file '${fr[Math.min(i, fr.length) - 1].file.replace(/\\/g, "/")}'`);
    const list = `${out}.txt`;
    writeFileSync(list, lines.join("\n"));
    const vp = this.vp;
    ff(["-f", "concat", "-safe", "0", "-i", list, "-vf", `scale=${vp.width}:${vp.height}:flags=lanczos,fps=30,tpad=stop_mode=clone:stop_duration=${(durMs / 1000).toFixed(3)},format=yuv420p`,
      "-t", (durMs / 1000).toFixed(3), "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-an", out]);
  }
}

// ---- beats --------------------------------------------------------------------------------------------------------
const state = {};
const checks = {};
function expect(beat, ok, what) { if (!ok) (checks[beat] ??= []).push(what); }

async function rectOf(locator, dx = 0) {
  const b = await locator.boundingBox().catch(() => null);
  return b ? { x: Math.round(b.x + dx), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) } : undefined;
}

/** Each beat: prepare (off camera), then act (on camera); returns { endAt, rects, record, pages }. */
const BEATS = {
  async "news-clean"() {
    const { page, id } = await openTab(`${SITE}/demo/caption-claims.html`);
    state.story = { page, id };
    const rec = new Recorder(page, "news-clean");
    await rec.start(); await sleep(2500);
    const actAt = Date.now();
    await startCaption(id);
    const frame = await captionFrame(page);
    state.story.frame = frame;
    await frame.getByTestId("cap-status").filter({ hasText: /claims? to check/ }).waitFor({ timeout: 120000 }).catch(() => undefined);
    const status = (await frame.getByTestId("cap-status").textContent().catch(() => "")) ?? "";
    const chip = (await frame.getByTestId("cap-chip").textContent().catch(() => "")) ?? "";
    expect("news", /claims? to check/.test(status), `the claims were found (status "${status}")`);
    expect("news", /device/i.test(chip), `chip says on this device (was "${chip}")`);
    const endAt = Date.now() + 5000; await sleep(5000);
    return { recs: [rec], actAt, endAt, rects: { "[data-testid=cap-chip]": await rectOf(frame.getByTestId("cap-chip")) }, record: { status, chip } };
  },
  async "news-ask"() {
    const { page, frame } = state.story;
    await frame.getByTestId("cap-more-btn").click();
    await sleep(600);
    await frame.getByTestId("cap-tab-page").click().catch(() => undefined);
    const input = frame.getByTestId("cap-ask-input");
    await input.waitFor({ timeout: 20000 }).catch(() => undefined);
    const rec = new Recorder(page, "news-ask");
    await rec.start(); await sleep(700);
    const actAt = Date.now();
    await input.click();
    await input.pressSequentially("When will the first trams run?", { delay: 50 });
    await sleep(400);
    await frame.getByTestId("cap-ask-go").click();
    const answer = frame.getByTestId("cap-ask-answer");
    await answer.waitFor({ timeout: 120000 }).catch(() => undefined);
    await frame.getByTestId("cap-ask-show").waitFor({ timeout: 60000 }).catch(() => undefined);
    const text = (await answer.innerText().catch(() => "")) ?? "";
    expect("ask", /2030/.test(text), `the answer names 2030 (was "${text.slice(0, 120)}")`);
    expect("ask", (await answer.getAttribute("data-src").catch(() => "")) === "on_device", "the answer ran on the device");
    await sleep(1200);
    await frame.getByTestId("cap-ask-show").click().catch(() => undefined);
    const endAt = Date.now() + 3200; await sleep(3200);
    return { recs: [rec], actAt, endAt, rects: {}, record: { answer: text.slice(0, 200) }, close: [page] };
  },
  async "shop-price"() {
    const { page, id } = await openTab(`${SITE}/demo/caption-shop-en.html`);
    await startCaption(id);
    const frame = await captionFrame(page);
    await frame.getByTestId("cap-status").waitFor({ timeout: 60000 }).catch(() => undefined);
    await sleep(2500);
    // Scrolled away from the price, so Show me the price has somewhere to take you.
    await page.mouse.wheel(0, 900).catch(() => undefined);
    await sleep(800);
    const rec = new Recorder(page, "shop-price");
    await rec.start(); await sleep(700);
    const actAt = Date.now();
    await frame.getByTestId("cap-more-btn").click();
    const show = frame.getByTestId("cap-product-seen-show");
    await show.waitFor({ timeout: 30000 }).catch(() => undefined);
    const line = (await frame.getByTestId("cap-product-seen").textContent().catch(() => "")) ?? "";
    expect("shop", /price/i.test(line) && /Show me the price/.test(line), `the facts line with Show me the price (was "${line}")`);
    await sleep(2200);
    await show.click().catch(() => undefined);
    const endAt = Date.now() + 3000; await sleep(3000);
    return { recs: [rec], actAt, endAt, rects: {}, record: { line }, close: [page] };
  },
  async "page-translate"() {
    const { page, id } = await openTab(`${SITE}/demo/caption-translate.html`);
    state.news = { page, id };
    const rec = new Recorder(page, "page-translate");
    await rec.start(); await sleep(1200);
    const actAt = Date.now();
    await startCaption(id);
    const frame = await captionFrame(page);
    state.news.frame = frame;
    await frame.getByTestId("cap-status").filter({ hasText: /Translated/ }).waitFor({ timeout: 120000 }).catch(() => undefined);
    const status = (await frame.getByTestId("cap-status").textContent().catch(() => "")) ?? "";
    const chip = (await frame.getByTestId("cap-chip").textContent().catch(() => "")) ?? "";
    expect("page", /Translated/.test(status), `status says translated (was "${status}")`);
    expect("page", /device/i.test(chip), `chip says on this device (was "${chip}")`);
    // Hold on the English page for most of the beat: the translation is the point, not the wait.
    const linger = Math.max(LINGER, holdOf(film.beats.find((x) => x.id === "page")) - 3500);
    const endAt = Date.now() + linger; await sleep(linger);
    if (process.env.FILM_DEBUG) { await page.screenshot({ path: join(RAW, "debug-page.png") }); log("frames", rec.frames.length, "last", Math.round(Date.now() - rec.frames.at(-1).t), "ms ago"); }
    const rects = { "[data-testid=cap-chip]": await rectOf(frame.getByTestId("cap-chip")) };
    return { recs: [rec], actAt, endAt, rects, record: { status, chip } };
  },
  async "page-original"() {
    const { page, frame } = state.news;
    const rec = new Recorder(page, "page-original");
    await rec.start(); await sleep(600);
    const actAt = Date.now();
    await frame.getByTestId("cap-original").click({ timeout: 5000 }).catch(() => undefined);
    const back = frame.getByTestId("cap-back");
    if (!(await back.isVisible().catch(() => false))) {
      // The strip's own key for the original page (U-67), from focus inside the strip.
      await frame.getByTestId("cap-more-btn").focus().catch(() => undefined);
      await page.keyboard.press("o");
    }
    await back.waitFor({ timeout: 10000 }).catch(() => undefined);
    expect("original", await page.evaluate(() => document.documentElement.hasAttribute("data-distill-original")), "the original page is shown");
    await sleep(1800);
    await back.click({ timeout: 5000 }).catch(async () => { await page.keyboard.press("o"); });
    await frame.getByTestId("cap-original").waitFor({ timeout: 10000 }).catch(() => undefined);
    const endAt = Date.now() + 1200; await sleep(1200);
    return { recs: [rec], actAt, endAt, rects: {}, close: [page] };
  },
  async "form-offer"() {
    const { page, id } = await openTab(`${SITE}/demo/guided-form.html`);
    state.form = { page, id };
    const rec = new Recorder(page, "form-offer");
    await rec.start(); await sleep(1000);
    const actAt = Date.now();
    await startCaption(id);
    const frame = await captionFrame(page);
    state.form.frame = frame;
    const guide = frame.getByTestId("cap-guide");
    await guide.waitFor({ timeout: 60000 }).catch(() => undefined);
    expect("form", await guide.isVisible().catch(() => false), "the strip offers Guide me in English");
    await guide.hover().catch(() => undefined);
    const endAt = Date.now() + LINGER; await sleep(LINGER);
    return { recs: [rec], actAt, endAt, rects: { "[data-testid=cap-guide]": await rectOf(guide) } };
  },
  async "form-wizard"() {
    const { page, id, frame } = state.form;
    // Off camera: Guide me in English asks for Fill, and the panel opens beside the page (the recorder lays the
    // panel page next to the tab, as Chrome draws its side panel).
    await frame.getByTestId("cap-guide").click().catch(() => undefined);
    await page.setViewportSize({ width: W - PANEL, height: H });
    // Its own window: a second tab in the same window would stop the form's tab from painting.
    const opened = ctx.waitForEvent("page");
    await bs.send("Target.createTarget", { url: `chrome-extension://${extId}/sidepanel.html?tabId=${id}`, newWindow: true });
    const panel = await opened;
    await panel.setViewportSize({ width: PANEL, height: H });
    await panel.waitForLoadState("load");
    const fillTab = panel.getByRole("tab", { name: /^Fill/ }).or(panel.getByRole("button", { name: /^Fill$/ })).first();
    await fillTab.click({ timeout: 15000 }).catch(() => undefined);
    const first = panel.locator("input[type=text]:visible, textarea:visible").first();
    await first.waitFor({ timeout: 60000 }).catch(() => undefined);
    state.form.panel = panel;
    const recs = [new Recorder(page, "form-wizard-page", { source: "cast" }), new Recorder(panel, "form-wizard-panel", { source: "cast" })];
    for (const r of recs) await r.start();
    await sleep(900);
    const actAt = Date.now();
    const typed = [];
    // Step 1 asks for the name and the address together: each visible box gets its answer, then Next writes them.
    const answers = ["Olena Kovalenko", "Lesní 27, Lhota u Lesa"];
    const boxes = panel.locator("input[type=text]:visible, textarea:visible");
    const n = Math.min(await boxes.count(), answers.length);
    for (let i = 0; i < n; i++) {
      const box = boxes.nth(i);
      await box.click();
      await box.fill("");
      await box.pressSequentially(answers[i], { delay: 55 });
      typed.push(answers[i]);
      await sleep(500);
    }
    await sleep(500);
    await panel.getByRole("button", { name: /^Next/ }).first().click().catch(() => undefined);
    await sleep(1500);
    const values = await page.evaluate(() => [...document.querySelectorAll("input, textarea")].map((e) => e.value).filter(Boolean));
    for (const t of typed) expect("wizard", values.includes(t), `"${t}" landed in the Czech form`);
    expect("wizard", typed.length === 2, `two answers typed (${typed.length})`);
    const endAt = Date.now() + 1500; await sleep(1500);
    return { recs, actAt, endAt, rects: {}, record: { typed: typed.length } };
  },
  async "form-guide"() {
    const { page, panel } = state.form;
    const recs = [new Recorder(page, "form-guide-page", { source: "cast" }), new Recorder(panel, "form-guide-panel", { source: "cast" })];
    for (const r of recs) await r.start();
    await sleep(600);
    const actAt = Date.now();
    const line = panel.getByTestId("guide-line");
    await line.scrollIntoViewIfNeeded().catch(() => undefined);
    const summary = panel.locator("details:has([data-testid=guide-line]) > summary, [data-testid=guide-line] summary").first();
    if (await summary.isVisible().catch(() => false)) await summary.click().catch(() => undefined);
    const text = (await panel.locator("body").innerText().catch(() => "")) ?? "";
    expect("guide", /example guide/i.test(text) && /no official instructions were checked/i.test(text), "the guide says it is an example and that nothing official was checked");
    const endAt = Date.now() + 3000; await sleep(3000);
    for (const r of recs) await r.stop();
    // Close the panel's window: a second window left open stops the next beats' window from painting.
    await panel.close().catch(() => undefined);
    return { recs, actAt, endAt, rects: {}, close: [page] };
  },
  async "claims-check"() {
    const { page, id } = await openTab(`${SITE}/demo/caption-claims.html`);
    // Off camera: Distill reads the story and finds its claims on the device first.
    await startCaption(id);
    const frame = await captionFrame(page);
    await frame.getByTestId("cap-status").filter({ hasText: /claims? to check/ }).waitFor({ timeout: 120000 }).catch(() => undefined);
    const rec = new Recorder(page, "claims-check");
    await rec.start(); await sleep(800);
    const actAt = Date.now();
    await frame.getByTestId("cap-more-btn").click();
    await sleep(700);
    await frame.getByTestId("cap-tab-check").click().catch(() => undefined);
    await sleep(1600);
    const agree = frame.getByTestId("cap-check-agree");
    await agree.waitFor({ timeout: 10000 }).catch(() => undefined);
    await agree.click().catch(() => undefined);
    // The top claims are checked by themselves, one after another; the first one the cloud answers is shown.
    const done = frame.locator("[data-testid=cap-check][data-state=done]").first();
    await done.waitFor({ timeout: 150000 }).catch(() => undefined);
    const first = done;
    const ok = await done.isVisible().catch(() => false);
    expect("check", ok, "a claim was checked in the cloud");
    if (ok) await done.scrollIntoViewIfNeeded().catch(() => undefined);
    const where = ok ? (((await first.getByTestId("cap-check-where").textContent().catch(() => "")) ?? "")) : "";
    expect("check", /cloud/i.test(where), `the verdict says in the cloud (was "${where}")`);
    const details = first.getByTestId("cap-check-details").locator("summary");
    if (await details.isVisible().catch(() => false)) { await sleep(800); await details.click().catch(() => undefined); }
    const endAt = Date.now() + LINGER + 800; await sleep(LINGER + 800);
    return { recs: [rec], actAt, endAt, rects: {}, record: { where }, close: [page] };
  },
  async layout() {
    const page = await ctx.newPage();
    await page.setViewportSize({ width: W, height: H });
    await page.goto(`${SITE}/`, { waitUntil: "load" });
    await page.bringToFront();
    const rec = new Recorder(page, "layout");
    await rec.start(); await sleep(800);
    const actAt = Date.now();
    await page.goto(`${SITE}/#/demo/pricing`);
    await sleep(1200);
    const layoutTab = page.locator("#tab-recast").or(page.getByRole("button", { name: "Layout" })).first();
    await layoutTab.click({ timeout: 20000 }).catch(() => undefined);
    const count = page.getByTestId("recast-count");
    await count.waitFor({ timeout: 180000 }).catch(() => undefined);
    const text = (await count.textContent().catch(() => "")) ?? "";
    expect("layout", text.length > 0, "the layout shows its left-out count");
    expect("layout", !(await page.getByTestId("recast-fallback").isVisible().catch(() => false)), "the layout was built (no fallback)");
    const endAt = Date.now() + LINGER + 1000; await sleep(LINGER + 1000);
    return { recs: [rec], actAt, endAt, rects: {}, record: { count: text }, close: [page] };
  },
  async "letter-read"() {
    const page = await ctx.newPage();
    await page.setViewportSize({ width: W, height: H });
    await page.goto(`${SITE}/`, { waitUntil: "load" });
    await page.bringToFront();
    await page.getByTestId("open-letter").waitFor({ timeout: 30000 });
    const rec = new Recorder(page, "letter-read");
    await rec.start(); await sleep(900);
    const actAt = Date.now();
    await page.getByTestId("open-letter").hover().catch(() => undefined);
    await sleep(400);
    await page.getByTestId("open-letter").locator("input[type=file]").setInputFiles(LETTER);
    const read = page.getByTestId("letter-read");
    // The answer streams first; the beat ends on the checked result (summary, deadline, amount, what to do).
    await page.getByTestId("letter-actions").waitFor({ timeout: 240000 }).catch(() => undefined);
    const deadline = (await page.getByTestId("letter-deadline").textContent().catch(() => "")) ?? "";
    expect("letter", /31/.test(deadline), `the deadline field reads the 31st (was "${deadline}")`);
    const body = (await read.innerText().catch(() => "")) ?? "";
    expect("letter", /31|March|2027/.test(body), "the deadline was read from the photo");
    expect("letter", /1[ ,.]?600/.test(body), "the amount due was read from the photo");
    expect("letter", /device/i.test(body), "the result says on this device");
    const endAt = Date.now() + LINGER + 1500; await sleep(LINGER + 1500);
    return { recs: [rec], actAt, endAt, rects: {}, record: { body: body.slice(0, 400) }, close: [page] };
  },
};

// ---- run ----------------------------------------------------------------------------------------------------------
const captureBeats = film.beats.filter((b) => b.capture);
const results = {};
for (const b of captureBeats) {
  const name = b.capture.beat;
  if (only.length && !only.includes(b.id) && !only.includes(name)) continue;
  log("beat", b.id, `(${name}), hold ${holdOf(b)} ms`);
  try {
    const r = await BEATS[name]();
    for (const rec of r.recs) await rec.stop();
    // A finished beat's tabs are closed, so their model work does not hold the on-device model for the next beat.
    for (const pg of r.close ?? []) await pg.close().catch(() => undefined);
    results[b.id] = r;
    log("  done", (checks[b.id] ?? []).length ? `checks failed: ${checks[b.id].join("; ")}` : "checks held");
  } catch (e) {
    results[b.id] = { error: String(e?.message ?? e) };
    log("  ERROR", results[b.id].error);
  }
}

// Each beat's window is the hold that ends at its end state (or, when the action was quicker, starts at the action).
const takeBeats = [];
const list = [];
let at = 0;
for (const b of captureBeats) {
  const r = results[b.id];
  const hold = holdOf(b);
  const seg = join(SEG, `${b.id}.mp4`);
  if (r && !r.error) {
    const recStart = Math.max(...r.recs.map((x) => x.frames[0]?.t ?? x.startedAt));
    const from = Math.max(recStart, r.endAt - hold); // the hold that ends on the end state
    if (r.recs.length === 1) r.recs[0].render(from, hold, seg);
    else {
      const parts = r.recs.map((x, i) => { const p = join(SEG, `${b.id}-${i}.mp4`); x.render(from, hold, p); return p; });
      ff(["-i", parts[0], "-i", parts[1], "-filter_complex", "[0:v][1:v]hstack=inputs=2,drawbox=x=1438:y=0:w=2:h=1080:color=0x9C86A6@1:t=fill[v]", "-map", "[v]", "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-pix_fmt", "yuv420p", seg]);
    }
  } else if (!existsSync(seg)) {
    ff(["-f", "lavfi", "-i", `color=c=0x371C46:s=${W}x${H}:r=30:d=${(hold / 1000).toFixed(3)}`, "-c:v", "libx264", "-pix_fmt", "yuv420p", seg]);
  }
  const prev = existsSync(join(FILM, "take/take.json")) ? JSON.parse(readFileSync(join(FILM, "take/take.json"), "utf8")).beats.find((x) => x.id === b.id) : undefined;
  const error = r ? [...(checks[b.id] ?? []), ...(r.error ? [r.error] : [])].join("; ") : prev?.error;
  takeBeats.push({ id: b.id, startMs: at, endMs: at + hold, rects: Object.fromEntries(Object.entries(r?.rects ?? prev?.rects ?? {}).filter(([, v]) => v)), clicks: [], ...(r?.record ? { record: r.record } : prev?.record ? { record: prev.record } : {}), ...(error ? { error } : {}) });
  list.push(`file '${seg.replace(/\\/g, "/")}'`);
  at += hold;
}
writeFileSync(join(SEG, "list.txt"), list.join("\n"));
ff(["-f", "concat", "-safe", "0", "-i", join(SEG, "list.txt"), "-c", "copy", join(FILM, "take/take.mp4")]);
const take = { video: "take/take.mp4", width: W, height: H, fps: 30, offsetUncertaintyMs: 34, beats: takeBeats };
writeFileSync(join(FILM, "take/take.json"), JSON.stringify(take, null, 2) + "\n");
await ctx.close();
const failed = takeBeats.filter((t) => t.error);
log(`take: ${takeBeats.length} beats, ${(at / 1000).toFixed(1)} s`);
for (const f of failed) log(`FAILED ${f.id}: ${f.error}`);
process.exit(failed.length ? 1 : 0);
