// Spark WP2: run() options and parts. `place` narrows a run to the device or (for a page task, after the person said
// yes) the cloud; an image part asks the on-device session for image input; `onText` streams and the finished answer is
// still parsed whole; the local model's image state; the model download through Firebase AI Logic.
import { afterEach, describe, expect, it, vi } from "vitest";

const getGenerativeModel = vi.fn();
const remoteValue = vi.fn((_s: unknown, key: string) => (key === "inference_mode" ? "prefer_on_device" : "a-cloud-model"));
let configured = true;
vi.mock("firebase/ai", () => ({ getGenerativeModel: (...a: unknown[]) => getGenerativeModel(...a) }));
vi.mock("./firebase", () => ({
  isFirebaseConfigured: () => configured,
  getFirebase: async () => (configured ? { ai: { tag: "ai" } } : null),
  remoteValue: (s: unknown, key: string) => remoteValue(s, key),
}));

const { run, localModelState, downloadLocalModel, AiError, CONSENTED_CLOUD_REASON } = await import("./ai");

type Params = { mode: string; inCloudParams?: unknown; onDeviceParams?: { createOptions?: { expectedInputs?: unknown }; promptOptions?: { responseConstraint?: unknown } } };
const paramsOf = (i = 0) => (getGenerativeModel.mock.calls[i] as [unknown, Params])[1];
const setLm = (lm: object | null) => {
  if (lm === null) delete (globalThis as { LanguageModel?: unknown }).LanguageModel;
  else (globalThis as { LanguageModel?: unknown }).LanguageModel = lm;
};
const whole = (text: string, inferenceSource = "on_device") => ({
  generateContent: async () => ({ response: { text: () => text, inferenceSource } }),
});

/** A model whose stream yields `pieces` (an Error piece throws there), with the final response's source. */
function streaming(pieces: (string | Error)[], inferenceSource = "on_device") {
  const generateContentStream = vi.fn(async () => {
    async function* gen() {
      for (const p of pieces) {
        if (p instanceof Error) throw p;
        yield { text: () => p };
      }
    }
    const failed = pieces.find((p): p is Error => p instanceof Error);
    const response = failed
      ? Promise.reject(failed)
      : Promise.resolve({ text: () => pieces.join(""), inferenceSource });
    return { stream: gen(), response };
  });
  return { generateContentStream, generateContent: vi.fn() };
}

const photo = { inlineData: { mimeType: "image/jpeg", data: "AAAA" } };

afterEach(() => {
  getGenerativeModel.mockReset();
  remoteValue.mockClear();
  configured = true;
  setLm(null);
  vi.restoreAllMocks();
});

describe("place", () => {
  it('"device" builds the page task ONLY_ON_DEVICE with no cloud params and reads no Remote Config mode', async () => {
    setLm({ availability: async () => "available" });
    getGenerativeModel.mockReturnValue(whole("{}"));
    await expect(run("readLetter", "a letter", {}, {}, { place: "device" })).resolves.toMatchObject({ source: "on_device" });
    expect(paramsOf().mode).toBe("only_on_device");
    expect(paramsOf().inCloudParams).toBeUndefined();
    expect(remoteValue).not.toHaveBeenCalledWith(expect.anything(), "inference_mode");
  });

  it('"device" with no LanguageModel refuses as device-only before a model exists', async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const err = await run("readLetter", "a letter", {}, {}, { place: "device" }).then(() => null, (e: unknown) => e);
    expect((err as InstanceType<typeof AiError>).kind).toBe("device-only");
    expect(getGenerativeModel).not.toHaveBeenCalled();
  });

  it('"cloud" on a values task throws before getGenerativeModel', async () => {
    setLm({ availability: async () => "available" });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    for (const task of ["suggestValue", "askPage", "explainError"] as const) {
      await expect(run(task, "my values", null, {}, { place: "cloud" }), task).rejects.toBeInstanceOf(AiError);
    }
    expect(getGenerativeModel).not.toHaveBeenCalled();
  });

  it('"cloud" on a page task builds ONLY_IN_CLOUD with the usual cloud params', async () => {
    getGenerativeModel.mockReturnValue(whole("{}", "in_cloud"));
    const r = await run("readLetter", [{ text: "read" }, photo], { type: "object" }, {}, { place: "cloud" });
    expect(r.source).toBe("in_cloud");
    expect(r.reason).toBe(CONSENTED_CLOUD_REASON); // never the Sieve's "not your own details": the person sent their photo
    expect(paramsOf().mode).toBe("only_in_cloud");
    expect(paramsOf().inCloudParams).toMatchObject({ model: "a-cloud-model", generationConfig: { responseMimeType: "application/json" } });
  });
});

describe("image parts", () => {
  it("ask the on-device session for text and image input, keeping the schema constraint, and pass the parts on", async () => {
    setLm({ availability: async () => "available" });
    const model = whole('{"summary":"ok"}');
    const generateContent = vi.spyOn(model, "generateContent");
    getGenerativeModel.mockReturnValue(model);
    const schema = { type: "object" };
    const parts = [{ text: "read this" }, photo];
    await expect(run("readLetter", parts, schema, {}, { place: "device" })).resolves.toMatchObject({ data: { summary: "ok" } });
    expect(paramsOf().onDeviceParams).toEqual({
      createOptions: { expectedInputs: [{ type: "text" }, { type: "image" }] },
      promptOptions: { responseConstraint: schema },
    });
    expect(generateContent).toHaveBeenCalledWith(parts);
  });

  it("a text-only prompt asks for text input only (the SDK default would also ask for image input)", async () => {
    getGenerativeModel.mockReturnValue(whole("{}"));
    await run("simplifyBlocks", "page", { type: "object" });
    expect(paramsOf().onDeviceParams).toEqual({
      createOptions: { expectedInputs: [{ type: "text" }] },
      promptOptions: { responseConstraint: { type: "object" } },
    });
  });

  it("a device run refuses an image type the on-device model does not take, before a model exists", async () => {
    setLm({ availability: async () => "available" });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const webp = { inlineData: { mimeType: "image/webp", data: "AAAA" } };
    await expect(run("readLetter", [{ text: "read" }, webp], {}, {}, { place: "device" })).rejects.toBeInstanceOf(AiError);
    expect(getGenerativeModel).not.toHaveBeenCalled();
  });
});

describe("onText", () => {
  it("receives the growing text, and data is the finished answer parsed like a whole one", async () => {
    setLm({ availability: async () => "available" });
    const model = streaming(['{"answer":"Pay', ' by 31 March",', '"blockId":"b1"}']);
    getGenerativeModel.mockReturnValue(model);
    const seen: string[] = [];
    const r = await run("askPage", "q", { type: "object" }, {}, { onText: (t) => seen.push(t) });
    expect(seen).toEqual(['{"answer":"Pay', '{"answer":"Pay by 31 March",', '{"answer":"Pay by 31 March","blockId":"b1"}']);
    expect(r.data).toEqual({ answer: "Pay by 31 March", blockId: "b1" });
    expect(model.generateContent).not.toHaveBeenCalled();
  });

  it("the source comes from the streamed final response", async () => {
    getGenerativeModel.mockReturnValue(streaming(["plain ", "text"], "in_cloud"));
    const r = await run("gist", "page", null, {}, { onText: () => undefined });
    expect(r).toMatchObject({ data: "plain text", source: "in_cloud" });
  });

  it("a stream that fails after the first chunk is not retried", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const model = streaming(['{"a":', new Error("[503 Service Unavailable] high demand")]);
    getGenerativeModel.mockReturnValue(model);
    const seen: string[] = [];
    const err = await run("gist", "page", {}, {}, { onText: (t) => seen.push(t) }).then(() => null, (e: unknown) => e);
    expect((err as InstanceType<typeof AiError>).kind).toBe("busy");
    expect(seen).toEqual(['{"a":']);
    expect(model.generateContentStream).toHaveBeenCalledTimes(1);
  });

  it("a stream that fails to start (nothing shown yet) gets the one transient retry", async () => {
    const model = streaming(["ok"]);
    const ok = model.generateContentStream.getMockImplementation()!;
    model.generateContentStream
      .mockImplementationOnce(async () => { throw new Error("[503 Service Unavailable] high demand"); })
      .mockImplementation(ok);
    getGenerativeModel.mockReturnValue(model);
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      const p = run("gist", "page", null, {}, { onText: () => undefined });
      await vi.runAllTimersAsync();
      await expect(p).resolves.toMatchObject({ data: "ok" });
    } finally { vi.useRealTimers(); }
    expect(model.generateContentStream).toHaveBeenCalledTimes(2);
  });
});

describe("localModelState({ image: true })", () => {
  it("asks for image input, and maps a throwing availability to unavailable", async () => {
    const availability = vi.fn(async (o?: { expectedInputs?: unknown }) => (o ? "downloadable" : "available"));
    setLm({ availability });
    await expect(localModelState({ image: true })).resolves.toBe("downloadable");
    expect(availability).toHaveBeenLastCalledWith({ expectedInputs: [{ type: "image" }] });
    await expect(localModelState()).resolves.toBe("available");
    expect(availability).toHaveBeenLastCalledWith();
    setLm({ availability: async () => { throw new TypeError("expectedInputs image is not supported"); } });
    await expect(localModelState({ image: true })).resolves.toBe("unavailable");
    setLm(null);
    await expect(localModelState({ image: true })).resolves.toBe("unavailable");
  });
});

describe("downloadLocalModel", () => {
  it("goes through Firebase AI Logic's initializeDeviceModel when Firebase is configured", async () => {
    const create = vi.fn();
    setLm({ availability: async () => "downloadable", create });
    const initializeDeviceModel = vi.fn(async (cb: (p: number) => void) => { cb(0.5); cb(1); });
    getGenerativeModel.mockReturnValue({ initializeDeviceModel });
    const progress: number[] = [];
    await downloadLocalModel((p) => progress.push(p));
    expect(paramsOf().mode).toBe("only_on_device");
    expect(paramsOf().inCloudParams).toBeUndefined();
    expect(initializeDeviceModel).toHaveBeenCalledTimes(1);
    expect(progress).toEqual([0.5, 1]);
    expect(create).not.toHaveBeenCalled();
  });

  function rawModel() {
    const destroy = vi.fn();
    const create = vi.fn(async (o: { monitor: (m: EventTarget) => void }) => {
      const m = new EventTarget();
      o.monitor(m);
      m.dispatchEvent(Object.assign(new Event("downloadprogress"), { loaded: 0.25 }));
      return { destroy };
    });
    return { create, destroy };
  }

  it("falls back to LanguageModel.create when Firebase is not configured", async () => {
    configured = false;
    const { create, destroy } = rawModel();
    setLm({ availability: async () => "downloadable", create });
    const progress: number[] = [];
    await downloadLocalModel((p) => progress.push(p));
    expect(getGenerativeModel).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledTimes(1);
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(progress).toEqual([0.25]);
  });

  it("falls back to LanguageModel.create when the SDK path throws", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { create } = rawModel();
    setLm({ availability: async () => "downloadable", create });
    getGenerativeModel.mockReturnValue({ initializeDeviceModel: async () => { throw new Error("Local LanguageModel API not available in this environment."); } });
    await downloadLocalModel(() => undefined);
    expect(create).toHaveBeenCalledTimes(1);
  });
});
