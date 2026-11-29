// Spark 2026-11-29 (WP3): Remote Config prompt_version against this person's saved guide, through the real data layer
// (Firestore replaced by a recorder). A guide built under another prompt version, or with none, is a cache miss: the
// steps are built again and the guide is overwritten, stamped with the active version.
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FieldStructure, FormGuideDoc, FormStructure, FormValues, UserSettingsDoc } from "@distill/engine";

const store = vi.hoisted(() => ({ guide: undefined as unknown, writes: [] as { path: string[]; data: unknown }[] }));
const active = vi.hoisted(() => ({ promptVersion: "1" }));
vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...path: string[]) => ({ path }),
  getDoc: async () => ({ exists: () => store.guide !== undefined, data: () => store.guide }),
  setDoc: async (ref: { path: string[] }, data: unknown) => { store.writes.push({ path: ref.path, data }); },
  collection: () => ({}),
  getDocs: async () => ({ docs: [] }),
}));
vi.mock("../firebase", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../firebase")>()),
  isFirebaseConfigured: () => true,
  getFirebase: async () => ({ db: {}, uid: "person-1", config: { prompt_version: active.promptVersion } }),
}));
const runMock = vi.hoisted(() => vi.fn());
vi.mock("../ai", async (importOriginal) => ({ ...(await importOriginal<typeof import("../ai")>()), run: runMock, aiAvailable: () => true }));

const { Wayfill } = await import("./Wayfill");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let el: HTMLElement;
const settle = async (n = 8) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
async function render(node: ReactNode) { await act(async () => { root!.render(node); }); await settle(); }

beforeEach(() => {
  el = document.createElement("div");
  document.body.appendChild(el);
  root = createRoot(el);
  runMock.mockReset();
  store.guide = undefined;
  store.writes.length = 0;
  active.promptVersion = "1";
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
const FP = "a".repeat(64);
const field: FieldStructure = { fieldId: "jmeno", kind: "text", label: "Jméno", required: true };
const s: FormStructure = { fingerprint: FP, url: "https://mv.example/", lang: "cs", title: "Žádost", fields: [field] };
const host = () => {
  const page: FormValues = {};
  return {
    label: () => "Test",
    getPage: vi.fn(),
    getForm: vi.fn(async () => s),
    readValues: vi.fn(async () => ({ ...page })),
    writeValues: vi.fn(async (_s: FormStructure, v: FormValues) => ({ written: Object.keys(v), failed: [] as string[] })),
    highlight: vi.fn(async () => undefined),
    showOriginal: vi.fn(async () => undefined),
  };
};
const cachedGuide = (promptVersion?: string): FormGuideDoc => ({
  structure: s,
  wizard: { fingerprint: FP, readerLang: "en", steps: [{ stepId: "jmeno", fieldIds: ["jmeno"], question: "Saved question?", explanation: "Saved earlier." }] },
  updatedAt: "2026-11-28T10:00:00.000Z",
  ...(promptVersion !== undefined ? { promptVersion } : {}),
});
const fresh = { data: { steps: [{ stepId: "jmeno", fieldIds: ["jmeno"], question: "Fresh question?", explanation: "Built now." }] }, source: "in_cloud", ms: 900, reason: "Runs in the cloud." };
const builds = () => runMock.mock.calls.filter((c) => c[0] === "buildWizard").length;
const heading = () => el.querySelector('[data-testid="wf-step"] h3')?.textContent;

describe("the saved guide and Remote Config prompt_version", () => {
  it("a guide built under prompt version 1, with 2 active, is rebuilt and saved again stamped 2", async () => {
    store.guide = cachedGuide("1");
    active.promptVersion = "2";
    runMock.mockResolvedValue(fresh);
    await render(<Wayfill host={host()} settings={settings} model={model as never} onShowOriginal={() => undefined} />);
    expect(builds()).toBe(1);
    expect(heading()).toBe("Fresh question?");
    expect(store.writes).toHaveLength(1);
    expect(store.writes[0]?.path).toEqual(["users", "person-1", "formGuides", FP]);
    expect((store.writes[0]?.data as FormGuideDoc).promptVersion).toBe("2");
  });

  it("a guide built under the active version is reused: no AI runs and nothing is written", async () => {
    store.guide = cachedGuide("2");
    active.promptVersion = "2";
    runMock.mockResolvedValue(fresh);
    await render(<Wayfill host={host()} settings={settings} model={model as never} onShowOriginal={() => undefined} />);
    expect(builds()).toBe(0);
    expect(heading()).toBe("Saved question?");
    expect(el.querySelector('[data-testid="origin-chip"]')?.textContent).toBe("Saved guide (no AI used)");
    expect(store.writes).toHaveLength(0);
  });

  it("a guide saved before prompt versions existed (no promptVersion) is a miss: rebuilt and stamped", async () => {
    store.guide = cachedGuide();
    runMock.mockResolvedValue(fresh);
    await render(<Wayfill host={host()} settings={settings} model={model as never} onShowOriginal={() => undefined} />);
    expect(builds()).toBe(1);
    expect(heading()).toBe("Fresh question?");
    expect((store.writes[0]?.data as FormGuideDoc).promptVersion).toBe("1");
  });
});
