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

const { causeOf, run } = await import("./ai");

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
