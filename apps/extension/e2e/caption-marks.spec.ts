// Spark round 5, r5-07: one system for every mark Distill puts on the page, in real Chromium. Quiet marks (the claims'
// underlines, the wash on things to do), the active mark (Show me, a tour's step, the ring on a place), and the notes
// (where a link goes, explain this word) in one shape. Checked: the marks still appear and keep their names, the active
// mark paints over the quiet ones, the ring uses the system's colours (not Distill's blue), the wash is weighed against
// the page's own text (full on a light page, fainter on a dark page with grey text, weighed again when Dark page turns
// on), the marks survive round 3's text splits (dates written your way), and Original and close take every mark off.
// Contrast numbers for docs/caption.md ("Round 5, r5-07") are printed and attached.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Frame, Page, Worker } from "playwright/test";
import { captionFrame, firstSight, showPart, startCaption } from "./caption";
import { expect, OUT, test } from "./harness";
import { contrastOf, markColours, marksNow } from "./marks";

const EVIDENCE = process.env.E2E_EVIDENCE_DIR || join(OUT, "evidence");
const shot = async (page: Page, name: string) => {
  mkdirSync(EVIDENCE, { recursive: true });
  await page.screenshot({ path: join(EVIDENCE, `${name}.jpg`), type: "jpeg", quality: 82 });
};

async function fakeModel(worker: Worker) {
  await worker.evaluate(async () => { await chrome.storage.session.set({ "distill:e2e:fakeAi": {} }); });
}
async function openMore(frame: Frame, part?: string) {
  await frame.getByTestId("cap-more-btn").click();
  await expect(frame.getByTestId("cap-more")).toBeVisible();
  // r5-02: More is in parts; the section asked for is in its part.
  if (part) await showPart(frame, part);
}
const unwrapTerms = (html: string) => html.replace(/<span data-distill-term="[a-z]+" data-distill-term-add="[^"]*" title="[^"]*">([^<]*)<\/span>/g, "$1");
const article = (page: Page) => page.locator("article").evaluate((el) => el.innerHTML)
  .then((html) => unwrapTerms(html).replace(/\s(data-distill-[a-z-]+)(="[^"]*")?/g, "").replace(/ style=""/g, ""));
/** Every trace of the marks on the page: highlights, attributes, style sheets. */
const traces = (page: Page) => page.evaluate(() => {
  const reg = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights;
  const names = Array.from(reg?.keys() ?? []).filter((n) => n.startsWith("distill-"));
  const sel = "[data-distill-claim], [data-distill-action], [data-distill-tour], [data-distill-place], [data-distill-locate], "
    + "#distill-claims-style, #distill-actions-style, #distill-tour-style, #distill-place-style, #distill-locate-style";
  return { names, left: document.querySelectorAll(sel).length };
});

test("marks: things to do get the quiet wash, Show me and a place get the active mark, over text splits; Original and close clear", async ({ distill }, info) => {
  const tab = await distill.openTab("caption-actions");
  const page = tab.page;
  await page.setViewportSize({ width: 1280, height: 800 });
  const before = await article(page);
  expect(await startCaption(distill.worker, tab.id)).toBe(true);
  const frame = await captionFrame(page);
  await firstSight(frame);
  await expect(frame.getByTestId("cap-status")).toHaveText(/7 things to do$/, { timeout: 10_000 });

  // U-57 (D4): no quiet mark at first sight; the things to do are asked for by showing their list in More.
  await page.waitForTimeout(500);
  expect((await marksNow(page)).ranges["distill-action"] ?? 0).toBe(0);
  await openMore(frame, "cap-actions");

  // Quiet: seven ranges underlined (a line in the text's own colour, no wash), under the active priority.
  await expect.poll(async () => (await marksNow(page)).ranges["distill-action"]).toBe(7);
  let now = await marksNow(page);
  expect(now.wash).toBeNull();
  expect(await page.locator("#distill-actions-style").textContent()).toContain("::highlight(distill-action) { text-decoration: underline solid color-mix(in srgb, currentColor 60%, transparent);");
  expect(now.priority["distill-action"]).toBe(0);

  // Round 3's text splits: dates written your way wrap the deadline in a span of its own; the marks are found again
  // over the split nodes, the same seven, the deadline's sentence whole.
  await expect.poll(() => page.locator("article [data-distill-term]").count()).toBeGreaterThan(0);
  await page.evaluate(() => document.dispatchEvent(new Event("distill:textsplit")));
  await page.waitForTimeout(300);
  const texts = await page.evaluate(() => Array.from((CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights.get("distill-action") ?? []).map((r) => r.toString()));
  expect(texts).toHaveLength(7);
  expect(texts).toContain("Kdo žádá o osvobození od poplatku, musí žádost podat do 28. 2. 2027.");

  // The key in More, in the Things to do section.
  const key = frame.getByTestId("cap-actions").getByTestId("cap-marks-key");
  await expect(key).toBeVisible();
  await expect(key).toContainText("On the page:");
  expect(await key.locator("[data-mark]").evaluateAll((els) => els.map((e) => e.getAttribute("data-mark")))).toEqual(["action", "active"]);

  // Active: Show me paints over the wash, in the system's find-in-page colours.
  await page.evaluate(() => scrollTo(0, 0));
  const items = frame.getByTestId("cap-action");
  await items.nth(2).getByTestId("cap-action-show").click();
  await expect.poll(async () => (await marksNow(page)).ranges["distill-action-show"]).toBe(1);
  now = await marksNow(page);
  expect(now.priority["distill-action-show"]).toBe(2);
  expect(await page.locator("#distill-actions-style").textContent()).toContain("::highlight(distill-action-show) { background-color: Mark; color: MarkText; }");
  await page.waitForTimeout(400);
  await shot(page, "r5-07-demo-actions");

  // A place (a contact block): the ring, MarkText inside Mark, never Distill's own blue.
  const contact = frame.getByTestId("cap-contact-item").first();
  await contact.getByRole("button", { name: "Show on page" }).click();
  await expect(page.locator("[data-distill-place]")).toHaveCount(1);
  const ring = await page.locator("[data-distill-place]").evaluate((el) => {
    const cs = getComputedStyle(el);
    return { outline: cs.outlineColor, style: cs.outlineStyle, shadow: cs.boxShadow };
  });
  expect(ring.outline).toBe("rgb(255, 255, 0)");
  expect(ring.style).toBe("solid");
  expect(ring.shadow).toContain("rgb(0, 0, 0)");
  await page.waitForTimeout(300);
  await shot(page, "r5-07-demo-ring");

  // Contrast on this light page (white main column, dark green text).
  const light = contrastOf((await markColours(page, "#pay"))!);
  expect(light).not.toBeNull();
  // U-57: the quiet line is drawn in the text's own colour (at 60%): as readable as the page's own text allows.
  expect(light!.underline).toBeGreaterThanOrEqual(4.5);
  expect(light!.activeText).toBeGreaterThan(19);
  expect(light!.ring).toBeGreaterThanOrEqual(4.4);
  // Chromium's system colours, as the pure table assumes them.
  expect([light!.colours.mark, light!.colours.markText]).toEqual(["rgb(255, 255, 0)", "rgb(0, 0, 0)"]);

  // Dark page on: the line follows the text's new colour by itself, and the ring still stands out.
  await showPart(frame, "cap-dark"); // r5-02: Settings
  await frame.getByTestId("cap-dark").click();
  await expect(frame.getByTestId("cap-dark")).toBeChecked();
  await page.waitForTimeout(500);
  const dark = contrastOf((await markColours(page, "#pay"))!);
  expect(dark).not.toBeNull();
  expect(dark!.underline).toBeGreaterThanOrEqual(Math.min(4.5, dark!.text));
  expect(dark!.ring).toBeGreaterThanOrEqual(4.4);
  await showPart(frame, "cap-actions");
  await items.nth(5).getByTestId("cap-action-show").click();
  await page.waitForTimeout(400);
  await shot(page, "r5-07-demo-darkpage");
  await showPart(frame, "cap-dark");
  // U-57: Settings shows no list of things to do: their lines are off while it shows.
  await expect.poll(async () => (await marksNow(page)).ranges["distill-action"] ?? 0).toBe(0);
  await frame.getByTestId("cap-dark").click();
  await expect(frame.getByTestId("cap-dark")).not.toBeChecked();
  await showPart(frame, "cap-actions");
  await expect.poll(async () => (await marksNow(page)).ranges["distill-action"]).toBe(7);

  // Original: no mark at all; Back to Distill: the quiet marks again.
  await frame.getByTestId("cap-original").click();
  await expect.poll(async () => Object.keys((await marksNow(page)).ranges).filter((n) => n !== "distill-action-show")).toEqual([]);
  await frame.getByTestId("cap-back").click();
  await openMore(frame, "cap-actions"); // Original closed More: the list asked for again
  await expect.poll(async () => (await marksNow(page)).ranges["distill-action"]).toBe(7);

  // Close: nothing is left, and the article is as it was (a ring still up included).
  if (!(await frame.getByTestId("cap-more").isVisible())) await openMore(frame);
  await showPart(frame, "cap-contact");
  await contact.getByRole("button", { name: "Show on page" }).click();
  await expect(page.locator("[data-distill-place]")).toHaveCount(1);
  expect(await startCaption(distill.worker, tab.id)).toBe(false);
  await expect.poll(() => traces(page)).toEqual({ names: [], left: 0 });
  expect(await article(page)).toBe(before);

  const table = { light, darkPage: dark };
  console.log(`r5-07 contrast (demo): ${JSON.stringify(table)}`);
  await info.attach("r5-07-contrast-demo.json", { body: JSON.stringify(table, null, 2), contentType: "application/json" });
});

test("marks: on a page dark already with grey text the line is in the text's own colour and nothing covers the words", async ({ distill }, info) => {
  const tab = await distill.openTab("caption-marks-dark");
  const page = tab.page;
  await page.setViewportSize({ width: 1280, height: 800 });
  expect(await startCaption(distill.worker, tab.id)).toBe(true);
  const frame = await captionFrame(page);
  await firstSight(frame);
  await openMore(frame, "cap-actions");
  await expect.poll(async () => (await marksNow(page)).ranges["distill-action"] ?? 0).toBeGreaterThanOrEqual(4);
  const now = await marksNow(page);
  const dark = contrastOf((await markColours(page, "#pay"))!);
  expect(dark).not.toBeNull();
  expect(dark!.text).toBeGreaterThanOrEqual(4.5);
  // U-57: no wash at all, so the grey text keeps exactly its own contrast; the line is drawn in that colour.
  expect(now.wash).toBeNull();
  expect(dark!.underline).toBe(dark!.text);
  await showPart(frame, "cap-action"); // r5-02: its part of More
  await frame.getByTestId("cap-action").first().getByTestId("cap-action-show").click();
  await page.waitForTimeout(400);
  await shot(page, "r5-07-demo-dark");
  expect(await startCaption(distill.worker, tab.id)).toBe(false);
  await expect.poll(() => traces(page)).toEqual({ names: [], left: 0 });
  console.log(`r5-07 contrast (dark demo): ${JSON.stringify(dark)}`);
  await info.attach("r5-07-contrast-dark.json", { body: JSON.stringify(dark, null, 2), contentType: "application/json" });
});

test("marks: claims are underlined quietly with one line style per verdict, the key names them, Show me is the active mark", async ({ distill }) => {
  const tab = await distill.openTab("caption-claims");
  const page = tab.page;
  await page.setViewportSize({ width: 1280, height: 760 });
  await fakeModel(distill.worker);
  expect(await startCaption(distill.worker, tab.id)).toBe(true);
  const frame = await captionFrame(page);
  await expect(frame.getByTestId("cap-status")).toHaveText(/6 claims to check$/, { timeout: 15_000 });
  // U-57 (D4): found and counted, but not drawn until the claims are shown in More.
  await expect(frame.getByTestId("cap-chip")).toHaveAttribute("data-claims-marked", "6");
  expect((await marksNow(page)).ranges["distill-claim"] ?? 0).toBe(0);
  await openMore(frame, "cap-claims");
  await expect.poll(async () => (await marksNow(page)).ranges["distill-claim"]).toBe(6);
  expect((await marksNow(page)).priority["distill-claim"]).toBe(0);

  // Every state has its own line: told apart without colour.
  const css = (await page.locator("#distill-claims-style").textContent()) ?? "";
  for (const [name, line] of [["distill-claim", "dotted"], ["distill-claim-supported", "solid"], ["distill-claim-disputed", "wavy"], ["distill-claim-mixed", "dashed"], ["distill-claim-notFound", "double"]]) {
    expect(css).toContain(`::highlight(${name}) { text-decoration: underline ${line};`);
  }

  const key = frame.getByTestId("cap-claims").getByTestId("cap-marks-key");
  await expect(key).toBeVisible();
  expect(await key.locator("[data-mark]").evaluateAll((els) => els.map((e) => e.getAttribute("data-mark")))).toEqual(["claim", "supported", "disputed", "mixed", "notFound", "active"]);
  // A screen reader hears how each sample looks.
  await expect(key).toContainText("wavy underline: disputed");

  await showPart(frame, "cap-claim-show"); // r5-02: its part of More
  await frame.getByTestId("cap-claim-show").nth(1).click();
  await expect.poll(async () => (await marksNow(page)).ranges["distill-show"]).toBe(1);
  expect((await marksNow(page)).priority["distill-show"]).toBe(2);
  await page.waitForTimeout(500);
  await shot(page, "r5-07-demo-claims");

  // The link note and the explain note: one shape (the same base style sheet in their shadow roots).
  // More closed and the link in the upper part of the window (not under the strip); a scroll takes a note down.
  await frame.getByTestId("cap-more-btn").click();
  await expect(frame.getByTestId("cap-more")).toBeHidden();
  await page.evaluate(() => { const r = document.querySelector("#budget-link")!.getBoundingClientRect(); scrollTo(0, Math.max(0, r.top + scrollY - 200)); });
  await page.waitForTimeout(300);
  await page.mouse.move(0, 0);
  await page.hover("#budget-link");
  await expect.poll(() => page.evaluate(() => (document.querySelector("distill-link-note")?.shadowRoot?.querySelector(".note")?.textContent ?? "").length)).toBeGreaterThan(0);
  const linkBox = await page.evaluate(() => {
    const box = document.querySelector("distill-link-note")!.shadowRoot!.querySelector(".note")!;
    const cs = getComputedStyle(box);
    return { radius: cs.borderRadius, font: cs.fontSize, border: cs.borderTopWidth, maxWidth: cs.maxWidth, title: !!box.querySelector(".title") };
  });
  // U-59: the Distill look (radius 10, 14 px, the brand's card), not the system's.
  expect(linkBox).toEqual({ radius: "10px", font: "14px", border: "1px", maxWidth: "320px", title: true });
  await shot(page, "r5-07-demo-linknote");
  // U-57: More closed: the claims' lines are off.
  expect((await marksNow(page)).ranges["distill-claim"] ?? 0).toBe(0);

  // Original and close (with the claims shown again).
  await page.mouse.move(0, 0);
  await openMore(frame, "cap-claims");
  await expect.poll(async () => (await marksNow(page)).ranges["distill-claim"]).toBe(6);
  await frame.getByTestId("cap-original").click();
  await expect.poll(async () => (await marksNow(page)).ranges["distill-claim"] ?? 0).toBe(0);
  await frame.getByTestId("cap-back").click();
  await openMore(frame, "cap-claims"); // Original closed More: the claims asked for again
  await expect.poll(async () => (await marksNow(page)).ranges["distill-claim"]).toBe(6);
  expect(await startCaption(distill.worker, tab.id)).toBe(false);
  await expect.poll(() => traces(page)).toEqual({ names: [], left: 0 });
});

test("marks: the explain note has the link note's shape", async ({ distill }) => {
  const tab = await distill.openTab("caption-explain");
  const page = tab.page;
  await page.setViewportSize({ width: 1280, height: 760 });
  await fakeModel(distill.worker);
  expect(await startCaption(distill.worker, tab.id)).toBe(true);
  await firstSight(await captionFrame(page));
  // Select words of the main text as a drag would (again, until the offer comes: the notes start right after Clean).
  const select = () => page.evaluate(() => {
    const t = document.querySelector("#dph")?.firstChild as Text | null;
    const at = t?.data.indexOf("kontrolní hlášení") ?? -1;
    if (!t || at < 0) return false;
    const r = document.createRange();
    r.setStart(t, at);
    r.setEnd(t, at + "kontrolní hlášení".length);
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(r);
    return true;
  });
  await expect.poll(async () => {
    if (!(await select())) return false;
    await page.waitForTimeout(600);
    return page.locator("distill-explain-note button", { hasText: "Explain" }).isVisible();
  }, { timeout: 10_000 }).toBe(true);
  await page.locator("distill-explain-note button", { hasText: "Explain" }).click();
  await expect(page.locator("distill-explain-note .note")).toHaveAttribute("data-phase", "shown", { timeout: 10_000 });
  const box = await page.evaluate(() => {
    const el = document.querySelector("distill-explain-note")!.shadowRoot!.querySelector(".note")!;
    const cs = getComputedStyle(el);
    return { radius: cs.borderRadius, font: cs.fontSize, border: cs.borderTopWidth, maxWidth: cs.maxWidth, title: !!el.querySelector(".title"), padding: cs.padding };
  });
  // U-59: the Distill look, as the link note.
  expect(box).toEqual({ radius: "10px", font: "14px", border: "1px", maxWidth: "320px", title: true, padding: "10px 12px" });
  // Where it came from, as the strip's source chip.
  expect(await page.evaluate(() => document.querySelector("distill-explain-note")!.shadowRoot!.querySelector(".src")?.getAttribute("data-src"))).toBe("on_device");
  await shot(page, "r5-07-demo-explainnote");
});
