// Ask this page (r3-08), the frame side: when the box may run, and that it says why when it may not. Spark WP2: the
// answer streams as plain text, and the door's verdict (answer or refusal) replaces the preview when the run ends.
import { createElement, act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const run = vi.fn();
vi.mock("@distill/web/ai", async (orig) => ({
  ...(await orig<typeof import("@distill/web/ai")>()),
  run: (...a: unknown[]) => run(...a),
  localModelState: async () => "available",
}));
const blocks = [{ id: "b1", text: "The office is open on Mondays. Bring your passport." }];
vi.mock("./send", () => ({
  tabId: 7,
  send: async (req: { type: string }) => {
    if (req.type === "distill:caption:mainText") return blocks;
    throw new Error(`unexpected ${req.type}`);
  },
}));
const runTask = vi.fn();
vi.mock("./runTask", () => ({
  canRunTask: async () => true, e2eFake: async () => null, retryHelps: () => true,
  runTask: (...a: unknown[]) => runTask(...a),
}));
vi.mock("../../offscreen/client", () => ({ deviceModelBlocked: () => false }));
vi.mock("./Translate", () => ({ readerLang: () => "en", shortReason: () => "it failed" }));

const { askBlocker, AskSection, BLOCKER_WORDS } = await import("./Ask");

describe("askBlocker", () => {
  it("runs only with AI set up, a frame the page lets the model run in, and a ready model on this device", () => {
    expect(askBlocker({ ai: true, blocked: false, model: "available" })).toBeNull();
    expect(askBlocker({ ai: false, blocked: false, model: "available" })).toBe("no-ai");
    expect(askBlocker({ ai: true, blocked: true, model: "available" })).toBe("blocked");
    expect(askBlocker({ ai: true, blocked: false, model: "downloadable" })).toBe("not-downloaded");
    expect(askBlocker({ ai: true, blocked: false, model: "downloading" })).toBe("not-downloaded");
    expect(askBlocker({ ai: true, blocked: false, model: "unavailable" })).toBe("no-model");
  });

  it("every reason says the question is not sent anywhere else", () => {
    for (const words of Object.values(BLOCKER_WORDS)) expect(words).toMatch(/never sent/);
  });
});

describe("the streamed answer", () => {
  let el: HTMLElement;
  let root: Root;
  const flush = async (n = 6) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
  const $ = (sel: string) => el.querySelector<HTMLElement>(sel);

  /** A run the test drives: it hands over `onText` and finishes when `finish` is called. */
  let onText: ((soFar: string) => void) | undefined;
  let finish: (data: unknown) => void;
  beforeEach(() => {
    run.mockReset();
    runTask.mockReset();
    run.mockImplementation((_task: string, _p: unknown, _s: unknown, _c: unknown, opts: { onText?: (t: string) => void }) => {
      onText = opts?.onText;
      return new Promise((resolve) => { finish = (data) => resolve({ data, source: "on_device", ms: 1, reason: "" }); });
    });
    el = document.createElement("div");
    document.body.append(el);
    root = createRoot(el);
  });
  afterEach(async () => { await act(async () => root.unmount()); el.remove(); });

  const ask = async () => {
    await act(async () => { root.render(createElement(AskSection, { report: {} as never, setReport: () => undefined, blocker: null })); });
    await flush();
    const input = $('[data-testid="cap-ask-input"]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "When is it open?");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { $('[data-testid="cap-ask-go"]')!.click(); });
    await flush();
  };
  const stream = async (t: string) => { await act(async () => { onText!(t); }); };

  it("runs askPage on the frame's own run with onText, showing the answer so far as text while it streams", async () => {
    await ask();
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0]![0]).toBe("askPage");
    expect(runTask).not.toHaveBeenCalled();
    expect($('[data-testid="cap-ask-waiting"]')).not.toBeNull();
    await stream('{"blockId":"b1","ans');
    expect($('[data-testid="cap-ask-preview"]')).toBeNull(); // nothing of the answer yet: still waiting
    await stream('{"blockId":"b1","answer":"On Mon');
    expect($('[data-testid="cap-ask-preview"]')?.textContent).toContain("On Mon");
    expect($('[data-testid="cap-ask-preview"]')?.textContent).toContain("Writing on this device...");
    await stream('{"blockId":"b1","answer":"On <b>Mondays</b>');
    expect($('[data-testid="cap-ask-preview"] .ask-text')?.textContent).toBe("On <b>Mondays</b>"); // text, never markup
    expect($('[data-testid="cap-ask-preview"] b')).toBeNull();
  });

  it("the door's answer replaces the preview", async () => {
    await ask();
    await stream('{"blockId":"b1","answer":"On Mondays');
    await act(async () => { finish({ answer: "On Mondays.", blockId: "b1", sentence: "The office is open on Mondays." }); });
    await flush();
    expect($('[data-testid="cap-ask-preview"]')).toBeNull();
    expect($('[data-testid="cap-ask-text"]')?.textContent).toBe("On Mondays.");
  });

  it("U-52: with a reason it cannot run, the section is not shown at all (More's footer says why)", async () => {
    await act(async () => { root.render(createElement(AskSection, { report: {} as never, setReport: () => undefined, blocker: "no-ai" })); });
    await flush();
    expect(el.childElementCount).toBe(0);
  });

  it("U-54: Ask is the primary button once the box holds a question; the privacy promise is the box's title, not a note", async () => {
    await act(async () => { root.render(createElement(AskSection, { report: {} as never, setReport: () => undefined, blocker: null })); });
    await flush();
    expect($('[data-testid="cap-ask-go"]')?.className).toBe("btn");
    expect($('[data-testid="cap-ask-input"]')?.title).toMatch(/never sent to the cloud/);
    expect(el.querySelector(".note")).toBeNull();
    const input = $('[data-testid="cap-ask-input"]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "When?");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect($('[data-testid="cap-ask-go"]')?.className).toBe("btn primary");
  });

  it("U-54: the answer sits in a card with where it ran, and the phone hears it arrived", async () => {
    const arrived = vi.fn();
    await act(async () => { root.render(createElement(AskSection, { report: {} as never, setReport: () => undefined, blocker: null, onAnswer: arrived })); });
    await flush();
    const input = $('[data-testid="cap-ask-input"]') as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "When is it open?");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { $('[data-testid="cap-ask-go"]')!.click(); });
    await flush();
    await act(async () => { finish({ answer: "On Mondays.", blockId: "b1", sentence: "The office is open on Mondays." }); });
    await flush();
    expect($('[data-testid="cap-ask-answer"]')?.classList.contains("ask-card")).toBe(true);
    expect($('[data-testid="cap-ask-where"]')?.textContent).toBe("On this device");
    expect(arrived).toHaveBeenCalled();
  });

  it("a refused answer leaves no preview on screen", async () => {
    await ask();
    await stream('{"blockId":"b1","answer":"On Sundays, with cake');
    await act(async () => { finish({ answer: "On Sundays, with cake.", blockId: "b1", sentence: "Cake is served on Sundays." }); });
    await flush();
    expect($('[data-testid="cap-ask-preview"]')).toBeNull();
    expect($('[data-testid="cap-ask-refused"]')?.dataset.why).toBe("not-on-page");
    expect(el.textContent).not.toContain("with cake");
  });
});
