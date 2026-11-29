// Wayfill against a real page (a happy-dom document, filled through the engine as the web host does): Next never
// erases or unticks what the person did not change, and a tick group takes several ticks.
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Window } from "happy-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ariaChoicesHtml from "../../../../packages/engine/test/corpus/aria-choices.html?raw";
import healthInsuranceHtml from "../../../../packages/engine/test/corpus/health-insurance.html?raw";
import * as eng from "@distill/engine";
import type { FormStructure, FormValues, UserSettingsDoc } from "@distill/engine";
import type { GuideStore } from "./guideStore";

vi.mock("../firebase", async (importOriginal) => ({ ...(await importOriginal<typeof import("../firebase")>()), isFirebaseConfigured: () => false }));
/** The model's answer for buildWizard, when a test gives one; otherwise no AI runs and the steps are the form's labels. */
const ai: { wizard: unknown } = { wizard: null };
vi.mock("../ai", async (importOriginal) => {
  const real = await importOriginal<typeof import("../ai")>();
  return {
    ...real,
    aiAvailable: () => ai.wizard !== null,
    run: async (task: string) => {
      if (task === "buildWizard" && ai.wizard) return { data: ai.wizard, source: "in_cloud", reason: "test", ms: 1 };
      throw new Error("no AI in this test");
    },
  };
});
const { Wayfill } = await import("./Wayfill");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let el: HTMLElement;
let page: Window | null = null;
const settle = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
async function render(node: ReactNode): Promise<void> {
  await act(async () => { root!.render(node); });
  await settle();
}
const q = (testId: string) => el.querySelector(`[data-testid="${testId}"]`);
const button = (text: string) => [...el.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);
const click = async (b: Element | null | undefined) => { expect(b).toBeTruthy(); await act(async () => { (b as HTMLElement).click(); }); await settle(); };
const stepTitle = () => q("wf-step")?.querySelector("h3")?.textContent ?? "";
async function typeInto(input: HTMLInputElement, text: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

beforeEach(() => {
  el = document.createElement("div");
  document.body.appendChild(el);
  root = createRoot(el);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  ai.wizard = null;
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  el.remove();
  await page?.happyDOM.close();
  page = null;
  vi.restoreAllMocks();
});

const settings = { readingLevel: "plain", readerLang: "en", recastEnabled: true, aiMode: "off" } as UserSettingsDoc;
const model = { state: "unavailable" as const, progress: null, download: async () => undefined, refresh: async () => undefined };

/** A page in its own window, and a host over it that reads and writes through the engine, as the web host does. Page
 *  scripts do not run: a test wires the page's behaviour itself. */
async function open(html: string) {
  page = new Window({ url: "https://forms.example/f" });
  page.document.write(html);
  await page.happyDOM.waitUntilComplete();
  const doc = page.document as unknown as Document;
  const writes: FormValues[] = [];
  const host = {
    label: () => "form",
    getPage: vi.fn(),
    getForm: vi.fn(async () => eng.extractForm(doc, "https://forms.example/f")),
    readValues: vi.fn(async (s: FormStructure) => eng.readValues(doc, s)),
    writeValues: vi.fn(async (s: FormStructure, v: FormValues) => { writes.push(v); return eng.writeValues(doc, s, v); }),
    readErrors: vi.fn(async (s: FormStructure) => eng.readErrors(doc, s)),
    highlight: vi.fn(async () => undefined),
    showOriginal: vi.fn(async () => undefined),
  };
  return { doc, host, writes };
}

/** A device-only guide store in memory, so "Forget my answers" is offered. */
function memoryStore(): GuideStore {
  const m = new Map<string, unknown>();
  return {
    load: async (k: string) => (m.get(k) ?? null) as never,
    save: async (k: string, v: unknown) => { m.set(k, v); },
    clear: async (k: string) => { m.delete(k); },
  } as unknown as GuideStore;
}

const TWO_TEXT = `<form><p><label for="jmeno">Jméno</label><input id="jmeno" required></p>
  <p><label for="pozn">Poznámka</label><input id="pozn"></p><p><label for="mesto">Město</label><input id="mesto"></p></form>`;

describe("the step card: question, field, Next", () => {
  const WIZ = {
    steps: [
      { stepId: "who", fieldIds: ["jmeno", "pozn"], question: "Name and note?", explanation: "Your name as in your passport.", expectedFormat: "Text", example: "Olena" },
      { stepId: "mesto", fieldIds: ["mesto"], question: "Which town?", explanation: "", expectedFormat: "DD.MM.YYYY" },
    ],
  };

  it("the question, then the fields under their form labels, then the help; no kicker, no generic format, no repeats", async () => {
    ai.wizard = WIZ;
    const { host } = await open(TWO_TEXT);
    await render(<Wayfill host={host as never} settings={settings} model={model as never} onShowOriginal={() => undefined} />);
    const card = q("wf-step")!;
    const order = [...card.children].map((c) => c.className || c.tagName);
    expect(order.indexOf("H3")).toBeLessThan(order.findIndex((c) => c.startsWith("wf-fields")));
    expect(order.findIndex((c) => c.startsWith("wf-fields"))).toBeLessThan(order.indexOf("wf-expl"));
    expect(card.querySelector(".wf-kick")).toBeNull();
    expect(card.querySelector(".wf-bar")?.textContent).toBe("Step 1 of 2 · 0 answered");
    expect(card.textContent).not.toContain("label on the form");
    expect([...card.querySelectorAll("label.wf-label")].map((l) => l.textContent)).toEqual(["On the form: Jméno (required)", "On the form: Poznámka"]);
    // "Text" says nothing: no format, no placeholder; the example stays as one muted caption.
    expect(q("wf-format")?.textContent).toBe("e.g. Olena");
    expect((card.querySelector("#wf-jmeno") as HTMLInputElement).placeholder).toBe("");
    // Next waits for the required answer and says why to assistive technology, not in a sentence on screen.
    const next = button("Next") as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    expect(document.getElementById(next.getAttribute("aria-describedby") ?? "")?.className).toBe("visually-hidden");
    // "What does this mean?" is a small "?" at the end of each label row.
    const asks = [...card.querySelectorAll('[data-testid="meaning-ask"]')];
    expect(asks.map((a) => a.getAttribute("aria-label"))).toEqual(["What does Jméno mean?", "What does Poznámka mean?"]);
    expect(asks.every((a) => a.parentElement?.classList.contains("wf-labelrow"))).toBe(true);
    // Remember is offered on the first step only (the choice holds for the whole guide).
    expect(card.querySelector("label.remember")).not.toBeNull();
    await click(button("Skip"));
    expect(q("wf-step")?.querySelector("label.remember")).toBeNull();
    expect(q("wf-format")?.textContent).toBe("DD.MM.YYYY");
  });

  it("a step titled with the form's own label (no AI) does not print the label twice", async () => {
    const { host } = await open(TWO_TEXT);
    await render(<Wayfill host={host as never} settings={settings} model={model as never} onShowOriginal={() => undefined} />);
    expect(stepTitle()).toBe("Jméno");
    const label = q("wf-step")!.querySelector("label.wf-label")!;
    expect(label.textContent).toBe("Jméno (required)");
    expect(label.querySelector(".visually-hidden")?.textContent).toBe("Jméno");
  });
});

describe("Next never erases what the person did not change", () => {
  it("keeps a value typed into the original after the steps were built, on an optional step", async () => {
    const { doc, host } = await open(TWO_TEXT);
    await render(<Wayfill host={host as never} settings={settings} model={model as never} onShowOriginal={() => undefined} />);
    await typeInto(el.querySelector("#wf-jmeno") as HTMLInputElement, "Olena");
    // The person types into the original pane while the wizard is on step 1.
    (doc.querySelector("#pozn") as HTMLInputElement).value = "Bez poznámky";
    await click(button("Next"));
    expect(stepTitle()).toContain("Poznámka");
    await click(button("Next"));
    expect((doc.querySelector("#pozn") as HTMLInputElement).value).toBe("Bez poznámky");
    expect((doc.querySelector("#jmeno") as HTMLInputElement).value).toBe("Olena");
  });

  it("shows a value the page holds on entering the step as already on the form", async () => {
    const { doc, host } = await open(TWO_TEXT);
    await render(<Wayfill host={host as never} settings={settings} model={model as never} onShowOriginal={() => undefined} />);
    (doc.querySelector("#pozn") as HTMLInputElement).value = "Bez poznámky";
    await click(button("Skip"));
    expect((el.querySelector("#wf-pozn") as HTMLInputElement).value).toBe("Bez poznámky");
    expect(q("on-form")?.textContent).toContain("Already on the form");
  });

  it("keeps an answer the page took while the step was on screen (an agent's answer the person accepted)", async () => {
    const { doc, host, writes } = await open(TWO_TEXT);
    await render(<Wayfill host={host as never} settings={settings} model={model as never} onShowOriginal={() => undefined} />);
    await click(button("Skip"));
    (doc.querySelector("#pozn") as HTMLInputElement).value = "Od agenta";
    await click(button("Next"));
    expect((doc.querySelector("#pozn") as HTMLInputElement).value).toBe("Od agenta");
    expect(writes).toEqual([]);
  });

  it("Forget my answers, then Next: the page keeps every value", async () => {
    const { doc, host } = await open(TWO_TEXT);
    await render(<Wayfill host={host as never} settings={settings} model={model as never} onShowOriginal={() => undefined} guideStore={memoryStore()} />);
    await typeInto(el.querySelector("#wf-jmeno") as HTMLInputElement, "Olena");
    await click(button("Next"));
    await typeInto(el.querySelector("#wf-pozn") as HTMLInputElement, "Bez poznámky");
    await click(button("Next"));
    await click(button("Back"));
    await click(button("Forget my answers"));
    await click(button("Next"));
    await click(button("Back"));
    await click(button("Back"));
    await click(button("Next"));
    expect((doc.querySelector("#jmeno") as HTMLInputElement).value).toBe("Olena");
    expect((doc.querySelector("#pozn") as HTMLInputElement).value).toBe("Bez poznámky");
  });

  it("empties a field when the person empties it in the wizard: clearing is the person's own action", async () => {
    const { doc, host } = await open(TWO_TEXT);
    (doc.querySelector("#pozn") as HTMLInputElement).value = "Stará poznámka";
    await render(<Wayfill host={host as never} settings={settings} model={model as never} onShowOriginal={() => undefined} />);
    await click(button("Skip"));
    await typeInto(el.querySelector("#wf-pozn") as HTMLInputElement, "");
    await click(button("Next"));
    expect((doc.querySelector("#pozn") as HTMLInputElement).value).toBe("");
  });
});

/** aria-choices.html with its page script wired by hand: a click flips aria-checked. */
async function ariaChoices() {
  const p = await open(ariaChoicesHtml);
  p.doc.querySelectorAll("[role=checkbox], [role=switch]").forEach((c) => {
    c.addEventListener("click", () => c.setAttribute("aria-checked", String(c.getAttribute("aria-checked") !== "true")));
  });
  p.doc.querySelectorAll("[role=radio]").forEach((r) => {
    r.addEventListener("click", () => r.parentElement?.querySelectorAll("[role=radio]").forEach((o) => o.setAttribute("aria-checked", String(o === r))));
  });
  return p;
}
const checked = (doc: Document, id: string) => doc.querySelector(`#${id}`)?.getAttribute("aria-checked");
const tick = (label: string) => [...el.querySelectorAll("label.choice")].find((l) => l.textContent?.includes(label))?.querySelector("input");

describe("a tick group takes several ticks", () => {
  it("ticks two of four boxes, both hold on the page and read back, and a box the page had ticked stays ticked", async () => {
    const { doc, host } = await ariaChoices();
    await render(<Wayfill host={host as never} settings={settings} model={model as never} onShowOriginal={() => undefined} />);
    await click(button("Skip")); // name
    await click(button("Skip")); // kind of trade
    expect(stepTitle()).toContain("Obory činnosti");
    // The page ticks one box itself after the step was entered: the wizard holds the box the page had already.
    (doc.querySelector("#obor-48") as HTMLElement).click();
    expect(el.querySelectorAll("label.choice input[type=checkbox]")).toHaveLength(4);
    await click(tick("Poskytování software"));
    await click(tick("Překladatelská"));
    await click(button("Next"));
    expect(["obor-56", "obor-63", "obor-72", "obor-48"].map((id) => checked(doc, id))).toEqual(["true", "true", "false", "true"]);
    const s = await eng.extractForm(doc, "https://forms.example/f");
    expect(eng.readValues(doc, s).obory?.split(",")).toHaveLength(3);
  });

  it("a page-ticked box the person never touched stays ticked after Next", async () => {
    const { doc, host } = await ariaChoices();
    (doc.querySelector("#obor-72") as HTMLElement).click();
    await render(<Wayfill host={host as never} settings={settings} model={model as never} onShowOriginal={() => undefined} />);
    await click(button("Skip"));
    await click(button("Skip"));
    expect(tick("Mimoškolní")?.checked).toBe(true);
    await click(tick("Poskytování software"));
    await click(button("Next"));
    expect(["obor-56", "obor-63", "obor-72", "obor-48"].map((id) => checked(doc, id))).toEqual(["true", "false", "true", "false"]);
    expect(el.querySelector(".wf-steps")?.textContent).toContain("Poskytování software a poradenství v oblasti IT, Mimoškolní výchova a vzdělávání");
  });
});

const DUVOD_EN = [
  { fieldId: "duvod", value: "1", label: "Starting a job" },
  { fieldId: "duvod", value: "2", label: "Changing health insurer" },
  { fieldId: "duvod", value: "3", label: "Birth of a child" },
  { fieldId: "duvod", value: "4", label: "Starting self-employment" },
];

describe("options in the reader's language", () => {
  async function toDuvod() {
    const p = await open(healthInsuranceHtml);
    await render(<Wayfill host={p.host as never} settings={settings} model={model as never} onShowOriginal={() => undefined} />);
    for (let i = 0; i < 6 && !stepTitle().match(/Why|Důvod/); i++) await click(button("Skip"));
    return p;
  }
  const select = () => el.querySelector("#wf-duvod") as HTMLSelectElement;

  it("shows the model's labels with the form's own words beside them, and writes the option's value", async () => {
    ai.wizard = { steps: [{ stepId: "duvod", fieldIds: ["duvod"], question: "Why are you registering?", explanation: "Pick the reason.", options: [
      ...DUVOD_EN, { fieldId: "duvod", value: "9", label: "Retiring" },
    ] }] };
    const { doc } = await toDuvod();
    expect(stepTitle()).toBe("Why are you registering?");
    expect([...select().options].slice(1).map((o) => o.textContent)).toEqual([
      "Starting a job (Zahájení zaměstnání)",
      "Changing health insurer (Změna zdravotní pojišťovny)",
      "Birth of a child (Narození dítěte)",
      "Starting self-employment (Zahájení samostatné výdělečné činnosti)",
    ]);
    expect([...select().options].slice(1).map((o) => o.value)).toEqual(["1", "2", "3", "4"]);
    expect(q("options-dropped")?.textContent).toBe("1 choice in your language could not be used, so it shows as the form writes it.");
    expect(q("options-as-written")).toBeNull();
    await act(async () => {
      select().value = "2";
      select().dispatchEvent(new Event("change", { bubbles: true }));
    });
    await click(button("Next"));
    expect((doc.querySelector("#duvod") as HTMLSelectElement).value).toBe("2");
    const s = await eng.extractForm(doc, "https://forms.example/f");
    expect(eng.readValues(doc, s).duvod).toBe("2");
    expect(el.querySelector(".wf-steps")?.textContent).toContain("Changing health insurer");
  });

  it("radio options show the reader's words with the original marked in the form's language", async () => {
    ai.wizard = { steps: [{ stepId: "pohlavi", fieldIds: ["pohlavi"], question: "Your sex?", explanation: "", options: [
      { fieldId: "pohlavi", value: "Z", label: "female" }, { fieldId: "pohlavi", value: "M", label: "male" },
    ] }] };
    const p = await open(healthInsuranceHtml);
    await render(<Wayfill host={p.host as never} settings={settings} model={model as never} onShowOriginal={() => undefined} />);
    for (let i = 0; i < 6 && stepTitle() !== "Your sex?"; i++) await click(button("Skip"));
    const choices = [...el.querySelectorAll("label.choice")];
    expect(choices.map((c) => c.textContent?.trim())).toEqual(["female žena", "male muž"]);
    expect([...el.querySelectorAll('[data-testid="option-original"]')].map((s) => s.getAttribute("lang"))).toEqual(["cs", "cs"]);
    expect(q("options-dropped")).toBeNull();
  });

  it("with no model, the options are as the form writes them, and the step says so", async () => {
    await toDuvod();
    expect([...select().options].slice(1).map((o) => o.textContent)).toEqual(["Zahájení zaměstnání", "Změna zdravotní pojišťovny", "Narození dítěte", "Zahájení samostatné výdělečné činnosti"]);
    expect(q("options-as-written")?.textContent).toBe("The choices are as the form writes them, in its own language.");
  });
});

const row = (fieldId: string) => el.querySelector(`[data-testid="account-row"][data-field="${fieldId}"]`);
const statuses = () => Object.fromEntries([...el.querySelectorAll('[data-testid="account-row"]')].map((r) => [r.getAttribute("data-field"), r.getAttribute("data-status")]));

describe("the finish account, re-read from the form", () => {
  it("a skipped required step gives one required-empty row whose link lands on that step; leaving asks once", async () => {
    const { host } = await open(TWO_TEXT);
    const onShowOriginal = vi.fn();
    await render(<Wayfill host={host as never} settings={settings} model={model as never} onShowOriginal={onShowOriginal} />);
    await click(button("Skip"));
    await typeInto(el.querySelector("#wf-pozn") as HTMLInputElement, "Bez poznámky");
    await click(button("Next"));
    await click(button("Skip"));
    expect(q("account-chip")?.textContent).toBe("No AI used");
    expect(statuses()).toEqual({ jmeno: "required-empty", pozn: "ok", mesto: "skipped-optional" });
    expect(el.querySelectorAll('[data-status="required-empty"]')).toHaveLength(1);
    expect(q("account-count")?.textContent).toContain("1 field is filled in on the original form, read back from it just now.");
    expect(row("pozn")?.textContent).toContain("Bez poznámky");
    // A verdict first: what still needs the person, the counts, then that row first; the fine rows wait folded away.
    expect(q("wf-done")?.querySelector("h3")?.textContent).toBe("1 answer still needed");
    expect([q("count-filled"), q("count-empty"), q("count-needed")].map((c) => c?.textContent)).toEqual(["1 filled", "1 left empty", "1 needed"]);
    expect(q("wf-account-problems")?.contains(row("jmeno"))).toBe(true);
    expect(q("wf-account-all")?.contains(row("pozn"))).toBe(true);
    expect(q("wf-account-all")?.querySelector("summary")?.textContent).toBe("See the other 2 answers");
    expect(row("pozn")?.textContent).not.toContain("In the form"); // a fine row says no more than its answer
    // Show original asks once, in a plain sentence, then continues.
    await click(button("Show original form"));
    expect(onShowOriginal).not.toHaveBeenCalled();
    expect(q("account-ask")?.textContent).toContain("1 required answer is still empty. The office may send the form back.");
    await click(button("Continue anyway"));
    expect(onShowOriginal).toHaveBeenCalledOnce();
    // The row's link goes to the step that asks for it.
    await click(row("jmeno")?.closest('[data-testid="account-group"]')?.querySelector('[data-testid="account-go"]'));
    expect(stepTitle()).toContain("Jméno");
  });

  it("a field a script cleared after its write is changed, and not counted", async () => {
    const { doc, host } = await open(TWO_TEXT);
    await render(<Wayfill host={host as never} settings={settings} model={model as never} onShowOriginal={() => undefined} />);
    await typeInto(el.querySelector("#wf-jmeno") as HTMLInputElement, "Olena");
    await click(button("Next"));
    expect((doc.querySelector("#jmeno") as HTMLInputElement).value).toBe("Olena");
    (doc.querySelector("#jmeno") as HTMLInputElement).value = ""; // the page's own script empties it
    await typeInto(el.querySelector("#wf-pozn") as HTMLInputElement, "Bez poznámky");
    await click(button("Next"));
    await click(button("Skip"));
    expect(statuses()).toMatchObject({ jmeno: "changed", pozn: "ok" });
    expect(row("jmeno")?.textContent).toContain("Changed on the form since you answered");
    expect(q("account-count")?.textContent).toMatch(/^1 field is filled in/);
  });

  it("a date the browser shows as YYYY-MM-DD is the date the person typed: ok", async () => {
    const { doc, host } = await open(`<form><p><label for="d">Datum narození</label><input type="date" id="d" required></p></form>`);
    await render(<Wayfill host={host as never} settings={settings} model={model as never} onShowOriginal={() => undefined} />);
    await typeInto(el.querySelector("#wf-d") as HTMLInputElement, "01.12.2026");
    await click(button("Finish"));
    expect((doc.querySelector("#d") as HTMLInputElement).value).toBe("2026-12-01");
    expect(statuses()).toEqual({ d: "ok" });
    expect(q("account-ask")).toBeNull();
    expect(q("wf-done")?.querySelector("h3")?.textContent).toBe("Ready to send");
    expect(q("wf-done")?.getAttribute("data-verdict")).toBe("ready");
    expect(q("wf-account-problems")).toBeNull();
    expect(q("wf-account-all")?.querySelector("summary")?.textContent).toBe("See all 1 answer");
  });

  it("a grouped step is answered only when every field it asks for was written", async () => {
    ai.wizard = { steps: [{ stepId: "who", fieldIds: ["jmeno", "pozn"], question: "Name and note?", explanation: "" }] };
    const { doc, host } = await open(TWO_TEXT);
    const jmeno = doc.querySelector("#jmeno") as HTMLInputElement;
    jmeno.addEventListener("input", () => { jmeno.value = ""; }); // the page refuses the name
    await render(<Wayfill host={host as never} settings={settings} model={model as never} onShowOriginal={() => undefined} />);
    await typeInto(el.querySelector("#wf-jmeno") as HTMLInputElement, "Olena");
    await typeInto(el.querySelector("#wf-pozn") as HTMLInputElement, "Bez poznámky");
    await click(button("Finish")); // the model's one step (an optional field it left out gets none)
    expect(q("write-problem")).not.toBeNull();
    await click(button("Go to the next step"));
    expect(el.querySelector(".wf-stepbtn")?.classList.contains("done")).toBe(false);
    expect(q("count-needed")?.textContent).toBe("1 needed");
    expect(statuses()).toMatchObject({ jmeno: "required-empty", pozn: "ok" });
  });

  it("a host that cannot read its answers back (a print-only PDF) says could not confirm, never in the form", async () => {
    const { host } = await open(TWO_TEXT);
    await render(<Wayfill host={{ ...host, readsBack: async () => false } as never} settings={settings} model={model as never} onShowOriginal={() => undefined} />);
    await typeInto(el.querySelector("#wf-jmeno") as HTMLInputElement, "Olena");
    await click(button("Next"));
    await click(button("Skip"));
    await click(button("Skip"));
    expect(statuses()).toEqual({ jmeno: "unconfirmed", pozn: "skipped-optional", mesto: "skipped-optional" });
    expect(row("jmeno")?.textContent).toContain("Could not confirm");
    expect(q("account-count")?.textContent).toContain("0 fields are filled in on the original form");
    expect(q("account-count")?.textContent).toContain("Distill could not confirm 1 more");
  });
});
