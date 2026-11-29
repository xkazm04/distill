// The letter-from-a-photo view against a stubbed `run()`: on the device first, the cloud only after the person's yes,
// no cloud at all in the on-device-only build or without Firebase, and the door's verdict in plain words.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalModelState } from "@distill/engine";
import { AiError, type AiPart, type RunOptions, type RunResult } from "../ai";

const runMock = vi.hoisted(() => vi.fn());
const env = vi.hoisted(() => ({ model: "available" as LocalModelState, deviceOnlyBuild: false, firebase: true }));
vi.mock("../ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ai")>()),
  run: runMock,
  localModelState: vi.fn(async () => env.model),
  downloadLocalModel: vi.fn(async () => undefined),
  isOnDeviceOnlyBuild: () => env.deviceOnlyBuild,
}));
vi.mock("../firebase", async (importOriginal) => ({ ...(await importOriginal<typeof import("../firebase")>()), isFirebaseConfigured: () => env.firebase }));
vi.mock("../photo", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../photo")>()),
  photoToJpeg: vi.fn(async () => ({ mimeType: "image/jpeg", data: "QUJD", width: 1200, height: 1600 })),
}));

const { LetterView } = await import("./LetterView");
const ai = await import("../ai");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let el: HTMLElement;
const q = (id: string) => el.querySelector(`[data-testid="${id}"]`);
async function settle(): Promise<void> {
  for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
async function click(b: Element | null): Promise<void> {
  expect(b, "button").toBeTruthy();
  await act(async () => { (b as HTMLButtonElement).click(); });
  await settle();
}
const photo = () => new File([new Uint8Array([1])], "letter.jpg", { type: "image/jpeg" });
async function open(props: { onBack?: () => void; onAnother?: () => void } = {}) {
  await act(async () => { root!.render(<LetterView file={photo()} readerLang="en" onBack={props.onBack ?? vi.fn()} onAnother={props.onAnother ?? vi.fn()} />); });
  await settle();
}

const answer = {
  sender: "Městský úřad Brno",
  subject: "Výzva k doplnění",
  lang: "cs",
  summary: "The office needs a copy of your passport.",
  deadline: "15. 12. 2026",
  amountDue: "1 200 Kč",
  actions: [{ what: "Send a copy of your passport.", by: "15. 12. 2026" }],
};
const result = (data: unknown, source: "on_device" | "in_cloud" = "on_device"): RunResult<unknown> =>
  ({ data, source, ms: 2100, reason: source === "on_device" ? "Runs on this device." : "Runs in the cloud." });

beforeEach(() => {
  el = document.body.appendChild(document.createElement("div"));
  root = createRoot(el);
  runMock.mockReset();
  Object.assign(env, { model: "available", deviceOnlyBuild: false, firebase: true });
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  el.remove();
  vi.restoreAllMocks();
});

describe("LetterView", () => {
  it("reads the photo on the device, streams the summary, then shows the checked fields as text", async () => {
    let release!: () => void;
    runMock.mockImplementation(async (_t: string, _p: AiPart[], _s: object, _c: object, opts: RunOptions) => {
      opts.onText?.('{"summary": "The office needs');
      await new Promise<void>((r) => { release = r; });
      return result({ ...answer, sender: "<b>Office</b>", extra: 1 });
    });
    await open();

    expect(ai.localModelState).toHaveBeenCalledWith({ image: true });
    expect(runMock).toHaveBeenCalledTimes(1);
    const [task, parts, schema, , opts] = runMock.mock.calls[0] as [string, AiPart[], object, object, RunOptions];
    expect(task).toBe("readLetter");
    expect(opts.place).toBe("device");
    expect(schema).toBeTruthy();
    expect(parts[0]).toHaveProperty("text");
    expect(parts[1]).toEqual({ inlineData: { mimeType: "image/jpeg", data: "QUJD" } });
    expect(el.textContent).toContain("Reading on this device...");
    expect(q("letter-preview")?.textContent).toBe("The office needs");

    await act(async () => release());
    await settle();
    expect(q("letter-summary")?.textContent).toBe(answer.summary);
    expect(q("letter-subject")?.textContent).toBe(answer.subject);
    expect(q("letter-deadline")?.textContent).toBe("15. 12. 2026");
    expect(q("letter-amount")?.textContent).toBe("1 200 Kč");
    expect(q("letter-actions")?.textContent).toContain("Send a copy of your passport.");
    expect(q("letter-sender")).toBeNull(); // the HTML-looking sender was refused by the door
    expect(el.querySelector("b")).toBeNull(); // never rendered as markup
    expect(q("letter-dropped")?.textContent).toBe("2 parts of the answer were left out.");
    expect(q("source-chip")?.textContent).toContain("On this device");
    expect(el.textContent).toContain("Written in Czech");
  });

  it("asks before the cloud when the device cannot read images, and runs nothing until the person says yes", async () => {
    env.model = "unavailable";
    runMock.mockResolvedValue(result(answer, "in_cloud"));
    await open();

    expect(q("letter-consent")?.textContent).toContain("It will contain what the letter shows: names, addresses, amounts.");
    expect(q("letter-consent")?.textContent).toContain("This device cannot read photos with its own AI.");
    // The Chrome setting is developer words: behind a closed disclosure, not in the body text.
    const hint = q("letter-flag-hint") as HTMLDetailsElement;
    expect(hint.tagName).toBe("DETAILS");
    expect(hint.open).toBe(false);
    expect(hint.querySelector("summary")?.textContent).toBe("Read photos on this device instead");
    expect(hint.textContent).toContain("chrome://flags/#prompt-api-for-gemini-nano-multimodal-input");
    expect(runMock).not.toHaveBeenCalled();

    await click(q("letter-send-cloud"));
    expect(runMock).toHaveBeenCalledTimes(1);
    expect((runMock.mock.calls[0] as unknown[])[4]).toMatchObject({ place: "cloud" });
    expect(q("source-chip")?.textContent).toContain("In the cloud");
  });

  it("offers the cloud when the device run fails as device-only", async () => {
    runMock.mockRejectedValueOnce(new AiError("device-only"));
    await open();
    expect(q("letter-consent")).toBeTruthy();
    expect(runMock).toHaveBeenCalledTimes(1);
  });

  it("goes back on Not now without sending anything", async () => {
    env.model = "unavailable";
    const onBack = vi.fn();
    await open({ onBack });
    await click(q("letter-not-now"));
    expect(onBack).toHaveBeenCalledOnce();
    expect(runMock).not.toHaveBeenCalled();
  });

  it("has no cloud button in the on-device-only build", async () => {
    Object.assign(env, { model: "unavailable", deviceOnlyBuild: true });
    await open();
    expect(q("letter-no-cloud")).toBeTruthy();
    expect(q("letter-send-cloud")).toBeNull();
    expect(el.textContent).toContain("does not send photos to the cloud");
  });

  it("has no cloud button without Firebase, and says AI is off", async () => {
    Object.assign(env, { model: "unavailable", firebase: false });
    await open();
    expect(q("letter-send-cloud")).toBeNull();
    expect(q("letter-no-cloud")?.textContent).toContain("AI features are off");
  });

  it("says plainly when the door refuses the answer", async () => {
    runMock.mockResolvedValue(result({ summary: "<script>x</script>", actions: [] }));
    await open();
    expect(q("letter-refused")?.textContent).toContain("could not read this letter from the photo");
    expect(q("letter-dropped")?.textContent).toBe("1 part of the answer was left out.");
    expect(el.querySelector("script")).toBeNull();
  });

  it("shows the download button for a downloadable model and reads on the device once it is ready", async () => {
    env.model = "downloadable";
    runMock.mockResolvedValue(result(answer));
    await open();
    expect(q("letter-download")).toBeTruthy();
    expect(runMock).not.toHaveBeenCalled();
    const download = [...el.querySelectorAll("button")].find((b) => b.textContent === "Download the model") ?? null;
    env.model = "available";
    await click(download);
    expect(ai.downloadLocalModel).toHaveBeenCalled();
    expect((runMock.mock.calls[0] as unknown[])[4]).toMatchObject({ place: "device" });
    expect(q("letter-summary")).toBeTruthy();
  });

  it("says the same thing on the consent as on the download offer a click before", async () => {
    env.model = "downloadable";
    await open();
    expect(q("letter-download")?.textContent).toContain("once the model is downloaded");
    await click(q("letter-cloud-instead"));
    expect(q("letter-consent")?.textContent).toContain("Reading on this device needs the model first.");
    expect(q("letter-consent")?.textContent).not.toContain("cannot read photos");
    expect(q("letter-consent")?.textContent).toContain("It will contain what the letter shows: names, addresses, amounts.");
    expect(runMock).not.toHaveBeenCalled();
  });

  it("leads the result with the deadline and the amount, then what to do; who sent it comes last, quietly", async () => {
    runMock.mockResolvedValue(result(answer));
    await open();
    const order = ["source-chip", "letter-summary", "letter-deadline", "letter-amount", "letter-actions", "letter-sender", "letter-subject"]
      .map((id) => q(id));
    order.forEach((n, i) => expect(n, String(i)).toBeTruthy());
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING, `${i}`).toBeTruthy();
    }
    expect(q("letter-deadline")?.closest(".letter-key")).toBeTruthy();
    expect(q("letter-sender")?.closest(".letter-about")).toBeTruthy();
  });

  it("shows a failed run in plain words with Try again", async () => {
    runMock.mockRejectedValueOnce(new AiError("busy")).mockResolvedValueOnce(result(answer));
    await open();
    expect(q("ai-problem")?.textContent).toContain("The AI is busy right now.");
    await click(q("ai-retry"));
    expect(runMock).toHaveBeenCalledTimes(2);
    expect(q("letter-summary")).toBeTruthy();
  });

  it("refuses a file that is not a photo in plain words", async () => {
    const { photoToJpeg, PhotoError, NOT_A_PHOTO } = await import("../photo");
    vi.mocked(photoToJpeg).mockRejectedValueOnce(new PhotoError(NOT_A_PHOTO));
    await open();
    expect(q("photo-error")?.textContent).toBe(NOT_A_PHOTO);
    expect(runMock).not.toHaveBeenCalled();
  });
});
