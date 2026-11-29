// WP4 on screen: the account line in Settings (anonymous -> linked Google account, the public build shows none), the
// App Check line of the model card's legend, and a realtime Remote Config change rebuilding the new layout.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FormStructure, FormValues, PageModel } from "@distill/engine";
import type { RunResult } from "../ai";
import type { AccountState, LinkResult } from "../firebase";
import type { PageHost } from "./host";

const runMock = vi.hoisted(() => vi.fn());
vi.mock("../ai", async (importOriginal) => ({ ...(await importOriginal<typeof import("../ai")>()), run: runMock }));

const fb = vi.hoisted(() => ({
  account: { kind: "anonymous" } as AccountState,
  link: vi.fn(),
  switched: new WeakSet<object>(),
  appCheck: "off" as "recaptcha" | "debug" | "off",
  configListener: null as null | ((keys: string[]) => void),
}));
vi.mock("../firebase", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../firebase")>()),
  accountState: async () => fb.account,
  linkGoogle: () => fb.link(),
  linkSwitchedAccount: (r: object) => fb.switched.has(r),
  appCheckMode: async () => fb.appCheck,
  onRemoteConfigChange: (l: (keys: string[]) => void) => { fb.configListener = l; return () => { fb.configListener = null; }; },
}));

const { Workspace } = await import("./Workspace");
const { ModelCard, ModelRow, WhereResults, APP_CHECK_WORDS } = await import("./chips");
const { forgetLayouts } = await import("./Recast");
const { LINK_WORDS } = await import("../firebase");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PAGE: PageModel = {
  url: "https://office.example/visit", title: "Visit", lang: "cs", kind: "article", formCount: 0,
  blocks: [{ id: "b0", kind: "paragraph", text: "The office is open on Monday." }],
};
const ok = <T,>(data: T): RunResult<T> => ({ data, source: "on_device", ms: 900, reason: "Ran on this device." });

class FakeHost implements PageHost {
  locate = async () => undefined;
  showOriginal = async () => undefined;
  label() { return "Visit"; }
  async getPage() { return PAGE; }
  async getForm(): Promise<FormStructure> { throw new Error("no form"); }
  async readValues() { return {}; }
  async writeValues(_s: FormStructure, v: FormValues) { return { written: Object.keys(v), failed: [] }; }
  async highlight() { /* nothing */ }
}

let root: Root | null = null;
let el: HTMLElement;
beforeEach(() => {
  localStorage.clear();
  forgetLayouts();
  fb.account = { kind: "anonymous" };
  fb.appCheck = "off";
  fb.link.mockReset();
  fb.configListener = null;
  runMock.mockReset();
  runMock.mockImplementation(async (task: string) => {
    if (task === "recast") return ok({ version: 1, nodes: [{ kind: "summary", title: "In short", text: "Open Monday.", sourceBlockIds: ["b0"] }] });
    return ok({ blocks: [] });
  });
  el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  el.remove();
});

async function settle() {
  for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
async function mount(initialTab: "focus" | "recast" = "focus") {
  await act(async () => { root!.render(<Workspace host={new FakeHost()} initialTab={initialTab} />); });
  await settle();
}
const q = (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);

describe("the account line in Settings", () => {
  it("shows Anonymous and the link button; after a link, the Google account's email", async () => {
    const linked: LinkResult = { ok: true, account: { kind: "google", email: "ada@example.com" } };
    fb.link.mockResolvedValue(linked);
    await mount();
    expect(q("account-state")?.textContent).toMatch(/Anonymous/);
    expect(q("account-link")?.textContent).toBe("Link your Google account");
    await act(async () => { q("account-link")!.click(); });
    await settle();
    expect(fb.link).toHaveBeenCalledTimes(1);
    expect(q("account-state")?.textContent).toBe("ada@example.com");
    expect(q("account-link")).toBeNull();
    expect(q("account-note")).toBeNull();
  });

  it("says so when Distill switched to an existing account, and when a link failed (the account stays)", async () => {
    const switched: LinkResult = { ok: true, account: { kind: "google", email: "ada@example.com" } };
    fb.switched.add(switched);
    fb.link.mockResolvedValueOnce({ ok: false, reason: "cancelled", words: LINK_WORDS.cancelled }).mockResolvedValueOnce(switched);
    await mount();
    await act(async () => { q("account-link")!.click(); });
    await settle();
    expect(q("account-note")?.textContent).toBe(LINK_WORDS.cancelled);
    expect(q("account-state")?.textContent).toMatch(/Anonymous/);
    await act(async () => { q("account-link")!.click(); });
    await settle();
    expect(q("account-note")?.textContent).toBe(LINK_WORDS.switched);
    expect(q("account-state")?.textContent).toBe("ada@example.com");
  });

  it("the public build (no account) shows no account line and no button", async () => {
    fb.account = { kind: "none" };
    await mount();
    expect(q("account")).toBeNull();
    expect(q("account-link")).toBeNull();
  });
});

describe("realtime Remote Config in the Workspace", () => {
  it("a recast_kinds change builds the new layout again; another key does not", async () => {
    await mount("recast");
    expect(runMock.mock.calls.filter((c) => c[0] === "recast")).toHaveLength(1);
    await act(async () => { fb.configListener?.(["inference_mode"]); });
    await settle();
    expect(runMock.mock.calls.filter((c) => c[0] === "recast")).toHaveLength(1);
    await act(async () => { fb.configListener?.(["recast_kinds"]); });
    await settle();
    expect(runMock.mock.calls.filter((c) => c[0] === "recast")).toHaveLength(2);
  });
});

describe("the model card's App Check line", () => {
  const model = { state: "available" as const, progress: null, download: async () => undefined, refresh: async () => undefined };
  for (const mode of ["recaptcha", "debug", "off"] as const) {
    it(`shows "${APP_CHECK_WORDS[mode]}"`, async () => {
      fb.appCheck = mode;
      await act(async () => { root!.render(<ModelCard model={model} />); });
      await settle();
      expect(q("app-check")?.textContent).toBe(APP_CHECK_WORDS[mode]);
      expect(q("app-check")?.dataset.mode).toBe(mode);
    });
  }
  it("words for each mode", () => {
    expect(APP_CHECK_WORDS).toEqual({
      recaptcha: "Verified with App Check (reCAPTCHA Enterprise)",
      debug: "Verified with App Check (debug token)",
      off: "App Check off",
    });
  });
});

describe("the sidebar's model row and \"Where results are made\"", () => {
  it("the App Check line sits in the folded legend, and a developer's debug token is not shown there", async () => {
    for (const mode of ["recaptcha", "off", "debug"] as const) {
      fb.appCheck = mode;
      await act(async () => { root!.render(<WhereResults key={mode} />); });
      await settle();
      expect((q("where-results") as HTMLDetailsElement).open, mode).toBe(false);
      if (mode === "debug") expect(q("app-check")).toBeNull();
      else expect(q("app-check")?.textContent).toBe(APP_CHECK_WORDS[mode]);
    }
  });

  it("one status row per model state, with a small secondary Download only when it can be downloaded", async () => {
    const words: Record<string, string> = {
      available: "On-device AI: ready", downloadable: "On-device AI: not downloaded", unavailable: "On-device AI: none on this device",
    };
    for (const state of ["available", "downloadable", "unavailable"] as const) {
      const download = vi.fn(async () => undefined);
      await act(async () => { root!.render(<ModelRow model={{ state, progress: null, download, refresh: async () => undefined }} />); });
      expect(q("model-state")?.dataset.state).toBe(state);
      expect(q("model-state")?.querySelector('[role="status"]')?.textContent).toBe(words[state]);
      const dl = q("model-download");
      if (state !== "downloadable") { expect(dl).toBeNull(); continue; }
      expect(dl?.className).toBe("btn btn-sm ws-modelrow-dl");
      await act(async () => { dl!.click(); });
      expect(download).toHaveBeenCalledOnce();
    }
    await act(async () => { root!.render(<ModelRow model={{ state: "downloading", progress: 0.42, download: async () => undefined, refresh: async () => undefined }} />); });
    expect(q("model-state")?.querySelector('[role="status"]')?.textContent).toBe("On-device AI: downloading 42%");
    expect(el.querySelector("progress")?.getAttribute("value")).toBe("42");
  });
});
