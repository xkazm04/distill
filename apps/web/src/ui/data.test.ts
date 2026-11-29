import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FormStructure, Wizard } from "@distill/engine";

// Firestore is replaced by a recorder: the test checks which document path each call names, and what is written.
const calls: { fn: string; path: string[]; data?: unknown }[] = [];
/** What a getDoc finds (none by default), and the active Remote Config prompt_version. */
const stored: { doc: unknown } = { doc: undefined };
const active = { promptVersion: "1" };
vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...path: string[]) => ({ path }),
  getDoc: async (ref: { path: string[] }) => {
    calls.push({ fn: "getDoc", path: ref.path });
    return { exists: () => stored.doc !== undefined, data: () => stored.doc };
  },
  setDoc: async (ref: { path: string[] }, data: unknown) => {
    calls.push({ fn: "setDoc", path: ref.path, data });
  },
  collection: () => ({}),
  getDocs: async () => ({ docs: [] }),
}));
vi.mock("../firebase", async (importOriginal) => ({
  remoteValue: (await importOriginal<typeof import("../firebase")>()).remoteValue,
  getFirebase: async () => ({ db: {}, uid: "person-1", config: { prompt_version: active.promptVersion } }),
}));

const { getFormGuide, saveFormGuide, saveSettings, saveGlossaryTerm, glossaryTerm, glossaryTermId, guideIsCurrent, DEFAULT_SETTINGS } = await import("./data");
const { rememberPapers, loadPapers } = await import("./papers");

const structure: FormStructure = { fingerprint: "fp123", url: "https://mv.example/zadost", lang: "cs", title: "Žádost", fields: [] };
const wizard: Wizard = { fingerprint: "fp123", readerLang: "en", steps: [] };

describe("form guides are per person", () => {
  beforeEach(() => { calls.length = 0; stored.doc = undefined; active.promptVersion = "1"; });

  it("reads users/{uid}/formGuides/{fingerprint}, never the old shared path", async () => {
    expect(await getFormGuide("fp123")).toBeNull();
    expect(calls).toEqual([{ fn: "getDoc", path: ["users", "person-1", "formGuides", "fp123"] }]);
  });

  it("writes structure and wizard only, under the person's own document", async () => {
    await saveFormGuide(structure, wizard);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.path).toEqual(["users", "person-1", "formGuides", "fp123"]);
    expect(Object.keys(calls[0]?.data as object).sort()).toEqual(["promptVersion", "structure", "updatedAt", "wizard"]);
  });

  it("refuses to write a guide that smuggles values", async () => {
    const dirty = { ...structure, values: { jmeno: "Zqxvlenka" } } as unknown as FormStructure;
    await expect(saveFormGuide(dirty, wizard)).rejects.toThrow(/values/);
    expect(calls).toHaveLength(0);
  });
});

// Spark 2026-11-29 (WP3): Remote Config prompt_version. A guide built under another prompt version is a cache miss.
describe("form guides carry the prompt version they were built under", () => {
  beforeEach(() => { calls.length = 0; stored.doc = undefined; active.promptVersion = "1"; });
  const cached = (promptVersion?: string) => ({ structure, wizard, updatedAt: "2026-11-28T10:00:00.000Z", ...(promptVersion !== undefined ? { promptVersion } : {}) });

  it("stamps the active prompt_version on every guide written", async () => {
    active.promptVersion = "2";
    await saveFormGuide(structure, wizard);
    expect((calls[0]?.data as { promptVersion?: string }).promptVersion).toBe("2");
  });

  it("reuses a guide built under the active version", async () => {
    stored.doc = cached("1");
    expect(await getFormGuide("fp123")).toEqual(cached("1"));
  });

  it("a guide built under another version, or with none, is a miss", async () => {
    active.promptVersion = "2";
    stored.doc = cached("1");
    expect(await getFormGuide("fp123")).toBeNull();
    stored.doc = cached();
    expect(await getFormGuide("fp123")).toBeNull();
    expect(guideIsCurrent({}, "1")).toBe(false);
    expect(guideIsCurrent({ promptVersion: "1" }, "1")).toBe(true);
  });
});

describe("my form words", () => {
  it("a term is the form's label, tidied, within the rules' cap", () => {
    expect(glossaryTerm("  Trvalý   pobyt: * ")).toBe("Trvalý pobyt");
    expect(glossaryTerm("x".repeat(500))).toHaveLength(200);
  });

  it("a term's id is stable per term and language, hex, and within the rules' 128 characters", async () => {
    const a = await glossaryTermId("Příjmení", "cs");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await glossaryTermId("příjmení:", "cs")).toBe(a);
    expect(await glossaryTermId("Příjmení", "sk")).not.toBe(a);
    expect(await glossaryTermId("Jméno", "cs")).not.toBe(a);
  });
});

// Tiger 2026-11-25, L1: the saved papers live in localStorage only. With papers saved, nothing written to Firestore
// carries one of them.
describe("saved papers never reach Firestore", () => {
  beforeEach(() => { calls.length = 0; stored.doc = undefined; localStorage.clear(); });

  it("no Firestore payload carries a saved fact", async () => {
    const form: FormStructure = { ...structure, fields: [
      { fieldId: "prijmeni", kind: "text", label: "Příjmení", required: true },
      { fieldId: "narozeni", kind: "date", label: "Datum narození", required: true },
      { fieldId: "email", kind: "email", label: "E-mail", required: false },
    ] };
    rememberPapers(form, { prijmeni: "Wbrtnovsky", narozeni: "1987-06-19", email: "zqx.wbrt@private.example" }, ["prijmeni", "narozeni", "email"]);
    expect(Object.keys(loadPapers())).toHaveLength(3);
    await saveFormGuide(form, wizard);
    await saveSettings(DEFAULT_SETTINGS);
    await saveGlossaryTerm("t1", { term: "příjmení", plain: "surname", lang: "cs" });
    expect(calls.filter((c) => c.fn === "setDoc")).toHaveLength(3);
    const sent = JSON.stringify(calls);
    for (const canary of ["Wbrtnovsky", "1987-06-19", "private.example"]) expect(sent).not.toContain(canary);
  });
});
