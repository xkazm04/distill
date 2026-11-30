// U-24: the source chip names the CAUSE of where a result ran ("Ran in the cloud: the model on this device is not
// downloaded yet"), not the routing policy ("Runs on this device when it can..."), which read as a contradiction next
// to an "In the cloud" chip. The source itself still comes from the SDK response.
import { afterEach, describe, expect, it, vi } from "vitest";

const getGenerativeModel = vi.fn();
const remoteValue = vi.fn((_s: unknown, key: string) => (key === "inference_mode" ? "prefer_on_device" : "a-cloud-model"));
vi.mock("firebase/ai", () => ({ getGenerativeModel: (...a: unknown[]) => getGenerativeModel(...a) }));
vi.mock("./firebase", () => ({
  isFirebaseConfigured: () => true,
  getFirebase: async () => ({ ai: {} }),
  remoteValue: (s: unknown, key: string) => remoteValue(s, key),
}));

const { causeOf, placeOf, run } = await import("./ai");

const setModel = (state: string | null) => {
  if (state) (globalThis as { LanguageModel?: unknown }).LanguageModel = { availability: async () => state };
  else delete (globalThis as { LanguageModel?: unknown }).LanguageModel;
};

describe("causeOf", () => {
  it("names why a prefer-on-device task went to the cloud, from the model on this device", () => {
    expect(causeOf("in_cloud", "prefer_on_device", "downloadable")).toBe("Ran in the cloud: the model on this device is not downloaded yet. The page text was sent, not your own details.");
    expect(causeOf("in_cloud", "prefer_on_device", "unavailable")).toMatch(/^Ran in the cloud: this browser has no built-in model\./);
    expect(causeOf("in_cloud", "prefer_on_device", "downloading")).toMatch(/still downloading/);
    expect(causeOf("in_cloud", "prefer_on_device", "available")).toMatch(/could not do this task/);
  });
  it("says nothing was sent when it ran on this device", () => {
    expect(causeOf("on_device", "prefer_on_device", "available")).toBe("Ran on this device. Nothing was sent.");
    expect(causeOf("on_device", "prefer_in_cloud", "available")).toMatch(/^Ran on this device: the cloud was not available/);
  });
  it("leaves a pinned task's own sentence alone (it already is the cause)", () => {
    expect(causeOf("on_device", "only_on_device", "available")).toBeNull();
    expect(causeOf("in_cloud", "only_in_cloud", "unavailable")).toBeNull();
    expect(causeOf("agent", "prefer_on_device", "available")).toBeNull();
  });
});

describe("run: the reason is the cause of this run", () => {
  afterEach(() => { getGenerativeModel.mockReset(); setModel(null); });

  it("in the cloud because the model is not downloaded yet", async () => {
    setModel("downloadable");
    getGenerativeModel.mockReturnValue({ generateContent: async () => ({ response: { text: () => "hi", inferenceSource: "in_cloud" } }) });
    const r = await run("simplifyBlocks", "a page", null);
    expect(r.source).toBe("in_cloud");
    expect(r.reason).toMatch(/^Ran in the cloud: the model on this device is not downloaded yet\./);
  });

  it("on this device", async () => {
    setModel("available");
    getGenerativeModel.mockReturnValue({ generateContent: async () => ({ response: { text: () => "hi", inferenceSource: "on_device" } }) });
    const r = await run("simplifyBlocks", "a page", null);
    expect(r.reason).toBe("Ran on this device. Nothing was sent.");
  });
});

// U-45: the loading line names where the work runs before the answer, only when that is certain.
describe("placeOf: where a run works before it answers", () => {
  it("a pinned task is where it is pinned; a cloud-first task starts in the cloud", () => {
    expect(placeOf("only_on_device", null)).toBe("device");
    expect(placeOf("only_in_cloud", null)).toBe("cloud");
    expect(placeOf("prefer_in_cloud", null)).toBe("cloud");
  });
  it("a device-first task waits for the model state: on the device only when the model is ready", () => {
    expect(placeOf("prefer_on_device", null)).toBeNull();
    expect(placeOf("prefer_on_device", "available")).toBe("device");
    for (const m of ["unavailable", "downloadable", "downloading"] as const) expect(placeOf("prefer_on_device", m)).toBe("cloud");
  });
  it("an unknown mode names no place", () => {
    expect(placeOf("something_else", "available")).toBeNull();
  });
});

describe("run: onPlace says where it works while it works", () => {
  afterEach(() => { getGenerativeModel.mockReset(); setModel(null); });

  it("a device-first task with the model ready: on this device, before the answer", async () => {
    setModel("available");
    const seen: string[] = [];
    let answered = false;
    getGenerativeModel.mockReturnValue({
      generateContent: async () => {
        await new Promise((r) => setTimeout(r, 5));
        answered = true;
        return { response: { text: () => "hi", inferenceSource: "on_device" } };
      },
    });
    await run("simplifyBlocks", "a page", null, {}, { onPlace: (p) => { expect(answered).toBe(false); seen.push(p); } });
    expect(seen).toEqual(["device"]);
  });

  it("a device-first task without a ready model: in the cloud", async () => {
    setModel("downloadable");
    const seen: string[] = [];
    getGenerativeModel.mockReturnValue({
      generateContent: async () => { await new Promise((r) => setTimeout(r, 5)); return { response: { text: () => "hi", inferenceSource: "in_cloud" } }; },
    });
    await run("simplifyBlocks", "a page", null, {}, { onPlace: (p) => seen.push(p) });
    expect(seen).toEqual(["cloud"]);
  });

  it("never names a place after the answer is in", async () => {
    setModel("available");
    let release: (s: string) => void = () => undefined;
    (globalThis as { LanguageModel?: unknown }).LanguageModel = { availability: () => new Promise<string>((r) => { release = r; }) };
    const seen: string[] = [];
    getGenerativeModel.mockReturnValue({ generateContent: async () => ({ response: { text: () => "hi", inferenceSource: "on_device" } }) });
    await run("simplifyBlocks", "a page", null, {}, { onPlace: (p) => seen.push(p) });
    release("available");
    await new Promise((r) => setTimeout(r, 0));
    expect(seen).toEqual([]);
  });

  it("a values task is on this device at once", async () => {
    setModel("available");
    const seen: string[] = [];
    getGenerativeModel.mockReturnValue({ generateContent: async () => ({ response: { text: () => "hi", inferenceSource: "on_device" } }) });
    await run("suggestValue", "a field", null, {}, { onPlace: (p) => seen.push(p) });
    expect(seen).toEqual(["device"]);
  });
});
