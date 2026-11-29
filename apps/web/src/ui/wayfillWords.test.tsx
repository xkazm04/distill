// Spark 2026-11-29 (WP3): "What does this mean?" on a form label (explainField, structure class) and "My form words"
// in Firestore; and explainError / suggestValue streaming their text in as it grows (values class, device only).
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FieldStructure, FormErrors, FormStructure, FormValues, GlossaryDoc, UserSettingsDoc } from "@distill/engine";
import type { RunOptions, RunResult } from "../ai";

const runMock = vi.hoisted(() => vi.fn());
vi.mock("../ai", async (importOriginal) => ({ ...(await importOriginal<typeof import("../ai")>()), run: runMock }));
const glossary = vi.hoisted(() => ({ ready: true, saved: [] as GlossaryDoc[] }));
const saveGlossaryTerm = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("./data", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./data")>()),
  glossaryReady: async () => glossary.ready,
  listGlossary: async () => glossary.saved,
  saveGlossaryTerm,
  getFormGuide: async () => null,
  saveFormGuide: async () => undefined,
}));

const { Wayfill } = await import("./Wayfill");
const { rememberAnswers } = await import("./profile");
const { engine } = await import("./engine");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let el: HTMLElement;
const settle = async (n = 6) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
async function render(node: ReactNode) { await act(async () => { root!.render(node); }); await settle(); }
const q = (testId: string, from: ParentNode = el) => from.querySelector(`[data-testid="${testId}"]`);
const button = (text: string) => [...el.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);
async function click(b: Element | null | undefined) { expect(b, "button").toBeTruthy(); await act(async () => { (b as HTMLElement).click(); }); await settle(); }
async function typeInto(input: HTMLInputElement, text: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle(2);
}
/** A promise the test resolves itself, so it can look at the screen while a streamed answer is still coming. */
function deferred<T>() { let resolve!: (v: T) => void; const promise = new Promise<T>((r) => { resolve = r; }); return { promise, resolve }; }

beforeEach(() => {
  el = document.createElement("div");
  document.body.appendChild(el);
  root = createRoot(el);
  runMock.mockReset();
  saveGlossaryTerm.mockClear();
  glossary.ready = true;
  glossary.saved = [];
  localStorage.clear();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  el.remove();
  vi.restoreAllMocks();
});

const settings: UserSettingsDoc = { readingLevel: "plain", readerLang: "en", recastEnabled: true };
const model = { state: "unavailable" as const, progress: null, download: async () => undefined, refresh: async () => undefined };
const ready = { ...model, state: "available" as const };
const field = (fieldId: string, label: string): FieldStructure => ({ fieldId, kind: "text", label, required: false });
const s: FormStructure = { fingerprint: "fp", url: "https://mv.example/", lang: "cs", title: "Žádost", fields: [field("prijmeni", "Příjmení"), field("rc", "Rodné číslo")] };
const wizard = { data: { steps: s.fields.map((f) => ({ stepId: f.fieldId, fieldIds: [f.fieldId], question: `What is ${f.label}?`, explanation: "Plain words." })) }, source: "in_cloud", ms: 900, reason: "Runs in the cloud." };
const result = <T,>(data: T, source: "on_device" | "in_cloud" = "on_device"): RunResult<T> => ({ data, source, ms: 300, reason: source === "on_device" ? "Runs on this device." : "Runs in the cloud." });

function fakeHost(errors: FormErrors = { fields: {}, form: [] }) {
  const page: FormValues = {};
  return {
    label: () => "Test",
    getPage: vi.fn(),
    getForm: vi.fn(async () => s),
    readValues: vi.fn(async () => ({ ...page })),
    writeValues: vi.fn(async (_s: FormStructure, v: FormValues) => { Object.assign(page, v); return { written: Object.keys(v), failed: [] as string[] }; }),
    readErrors: vi.fn(async () => errors),
    highlight: vi.fn(async () => undefined),
    showOriginal: vi.fn(async () => undefined),
  };
}

describe("What does this mean? on a form label", () => {
  const PLAIN = "Your surname, as in your passport. Use the same spelling as on your documents.";
  const runs = (answer: unknown = PLAIN) => runMock.mockImplementation(async (task: string) => (task === "explainField" ? result(answer, "in_cloud") : wizard));

  it("runs explainField with the form's structure only (never what was typed), shows the explanation with where it ran, saves label + explanation, and lists it", async () => {
    runs();
    glossary.saved = [{ term: "Trvalý pobyt", plain: "Where you officially live.", lang: "cs" }];
    await render(<Wayfill host={fakeHost()} settings={settings} model={model as never} onShowOriginal={() => undefined} />);
    await typeInto(el.querySelector("#wf-prijmeni") as HTMLInputElement, "Zqxwbrtnovska");
    await click(q("meaning-ask"));

    const call = runMock.mock.calls.find((c) => c[0] === "explainField");
    expect(call?.[1]).toBe(engine.prompts.explainField(s, "prijmeni", "en"));
    expect(call?.[1]).toContain("Příjmení");
    expect(call?.[1]).not.toContain("Zqxwbrtnovska"); // a value never goes into a cloud-eligible prompt
    expect(call?.[2]).toBeNull();
    expect(engine.route("explainField").promptClass).toBe("structure");
    expect(q("meaning-text")?.textContent).toBe(PLAIN);
    expect(q("source-chip", q("meaning")!)?.textContent).toContain("In the cloud");

    await click(q("meaning-save"));
    expect(saveGlossaryTerm).toHaveBeenCalledTimes(1);
    const [termId, doc] = saveGlossaryTerm.mock.calls[0] as unknown as [string, GlossaryDoc];
    expect(termId).toMatch(/^[0-9a-f]{64}$/);
    expect(doc).toEqual({ term: "Příjmení", plain: PLAIN, lang: "cs" });
    expect(JSON.stringify(saveGlossaryTerm.mock.calls)).not.toContain("Zqxwbrtnovska");
    expect(q("meaning-saved")?.textContent).toBe("Saved to your form words: only the label and its meaning, never your answers.");

    const list = q("form-words");
    expect(list?.querySelector("summary")?.textContent).toBe("My form words (2)");
    const words = [...el.querySelectorAll('[data-testid="form-word"]')].map((w) => [w.querySelector("dt")?.textContent, w.querySelector("dd")?.textContent]);
    expect(words).toEqual([["Příjmení", PLAIN], ["Trvalý pobyt", "Where you officially live."]]);
  });

  it("without Firestore or a signed-in person: the explanation still shows, but no Save and no list", async () => {
    runs();
    glossary.ready = false;
    await render(<Wayfill host={fakeHost()} settings={settings} model={model as never} onShowOriginal={() => undefined} />);
    await click(q("meaning-ask"));
    expect(q("meaning-text")?.textContent).toBe(PLAIN);
    expect(q("meaning-save")).toBeNull();
    expect(q("form-words")).toBeNull();
  });

  it("an answer with markup passes no door: left out, counted on screen, never rendered, nothing to save", async () => {
    runs('<b onclick="x()">Surname</b>');
    await render(<Wayfill host={fakeHost()} settings={settings} model={model as never} onShowOriginal={() => undefined} />);
    await click(q("meaning-ask"));
    expect(q("meaning-left-out")?.textContent).toContain("1 explanation left out: it was not plain text.");
    expect(el.querySelector("b")).toBeNull();
    expect(q("meaning-save")).toBeNull();
  });
});

describe("streamed short answers (on this device only)", () => {
  it("explainError shows the text as it grows, then the finished answer with where it ran", async () => {
    const done = deferred<RunResult<string>>();
    let push: ((t: string) => void) | undefined;
    runMock.mockImplementation(async (task: string, _p: unknown, _s: unknown, _c: unknown, opts?: RunOptions) => {
      if (task !== "explainError") return wizard;
      push = opts?.onText;
      return done.promise;
    });
    const host = fakeHost({ fields: { prijmeni: { text: "Příjmení je povinné", source: "nearby" } }, form: [] });
    await render(<Wayfill host={host} settings={settings} model={ready as never} onShowOriginal={() => undefined} />);
    expect(push, "explainError was asked with onText").toBeTypeOf("function");

    await act(async () => { push!("The form needs"); });
    expect(q("error-growing", q("field-error")!)?.textContent).toBe("The form needs");
    await act(async () => { push!("The form needs your surname."); });
    expect(q("error-growing")?.textContent).toBe("The form needs your surname.");
    expect(q("error-explained")).toBeNull();

    await act(async () => { done.resolve(result("The form needs your surname. Type it as in your passport.")); });
    await settle();
    expect(q("error-growing")).toBeNull();
    expect(q("error-explained")?.textContent).toContain("Type it as in your passport.");
    expect(q("source-chip", q("field-error")!)?.textContent).toContain("On this device");
    // A late piece after the answer never brings the growing text back.
    await act(async () => { push!("The form"); });
    expect(q("error-growing")).toBeNull();
  });

  it("suggestValue shows the text as it grows, then the finished answer fills the field", async () => {
    rememberAnswers({ prijmeni: "Novakova" });
    const done = deferred<RunResult<string>>();
    let push: ((t: string) => void) | undefined;
    runMock.mockImplementation(async (task: string, _p: unknown, _s: unknown, _c: unknown, opts?: RunOptions) => {
      if (task !== "suggestValue") return wizard;
      push = opts?.onText;
      return done.promise;
    });
    await render(<Wayfill host={fakeHost()} settings={settings} model={ready as never} onShowOriginal={() => undefined} />);
    await click(button("Suggest from my saved answers"));
    expect(push, "suggestValue was asked with onText").toBeTypeOf("function");

    await act(async () => { push!("Nova"); });
    expect(q("suggest-growing")?.textContent).toBe("Suggesting: Nova");
    await act(async () => { push!("Novakova"); });
    expect(q("suggest-growing")?.textContent).toBe("Suggesting: Novakova");

    await act(async () => { done.resolve(result("Novakova")); });
    await settle();
    expect(q("suggest-growing")).toBeNull();
    expect((el.querySelector("#wf-prijmeni") as HTMLInputElement).value).toBe("Novakova");
    expect(el.textContent).toContain("Suggested from your saved answers. Please check it.");
    await act(async () => { push!("Nov"); });
    expect(q("suggest-growing")).toBeNull();
  });
});
