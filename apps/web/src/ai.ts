// The one wrapper every AI call goes through. It asks the engine's Sieve (`route`) where the task may run, builds the
// Firebase AI Logic model for that decision, and reports where it ran (from the SDK response, not from a guess).
import { getGenerativeModel, type InferenceMode as SdkMode, type OnDeviceParams, type Part } from "firebase/ai";
import { LETTER_IMAGE_TYPES } from "@distill/engine";
import { engine, type InferenceSource, type LocalModelState, type RouteDecision, type Task } from "./ui/engine";
import { getFirebase, isFirebaseConfigured, remoteValue } from "./firebase";
import { agentQueue, AgentStop, type AgentStopKind } from "./ui/agentQueue";

export interface RunResult<T> {
  data: T;
  source: InferenceSource;
  ms: number;
  /** The Sieve's plain-words reason, shown on hover of the source chip. */
  reason: string;
}

/** The ONE place a person's-values task is pinned to the device. A `values` prompt never gets a cloud model. */
const VALUES_TASK_MODE = "only_on_device" as const;

/**
 * The public extension build (VITE_EXT_VARIANT=public) runs EVERY task on the device: no task gets a cloud model, so
 * the build needs no App Check and can be shared. The comparison is replaced at build time; in tests it reads the
 * stubbed env. The web app and the build-it-yourself extension ("own") are not this build.
 */
export function isOnDeviceOnlyBuild(): boolean {
  return import.meta.env.VITE_EXT_VARIANT === "public";
}

/** What the model card says in the on-device-only build. */
export const ON_DEVICE_ONLY_NOTE = "This version of Distill works only with the AI model on this device. Nothing is sent to the cloud.";

/** What went wrong, as a kind the surfaces can design for. The message is always plain words. */
export type AiFailure =
  | "busy" | "not-genuine" | "device-only" | "not-configured" | "other" | "needs-cloud"
  | "agent-timeout" | "agent-cancelled" | "agent-stale" | "agent-gone";

/** Every sentence a person can see about a failed AI call. Raw SDK text never reaches the screen. */
export const AI_WORDS: Record<AiFailure, string> = {
  busy: "The AI is busy right now. Try again in a moment.",
  "not-genuine": "This app could not prove it is genuine to the AI service.",
  "device-only": isOnDeviceOnlyBuild()
    ? "This version of Distill uses only the AI model on this device, and it is not ready on this device."
    : "Suggestions and checks only run on this device, and this device has no model for them. Type your answers instead.",
  "not-configured": "AI features are off in this copy of Distill.",
  "needs-cloud": "Checking on the web needs the cloud; this version of Distill uses only the AI on this device.",
  other: "Something went wrong with the AI.",
  "agent-timeout": "Your agent did not answer in time.",
  "agent-cancelled": "You stopped waiting for your agent.",
  "agent-stale": "The page changed while your agent was working on it.",
  "agent-gone": "The connection to your agent stopped before it answered.",
};

const AGENT_FAILURE: Record<AgentStopKind, AiFailure> = {
  timeout: "agent-timeout", cancelled: "agent-cancelled", stale: "agent-stale", gone: "agent-gone",
};

/** The source chip's reason for an answer made by the person's agent. */
export const AGENT_REASON = "Made by your own agent (Claude Code or agy) on this computer, from the page text. Distill checked it like its own AI's answers.";

/** A failed AI call in plain words. `retry` says whether trying again can help, so a surface offers "Try again". */
export class AiError extends Error {
  readonly retry: boolean;
  constructor(readonly kind: AiFailure) {
    super(AI_WORDS[kind]);
    this.name = "AiError";
    this.retry = kind === "busy" || kind === "other" || kind.startsWith("agent-");
  }
}

export class NotConfiguredError extends AiError {
  constructor() {
    super("not-configured");
  }
}

/** The status an SDK error carries: `customErrorData.status`, else the "[503 ...]" the SDK writes into the message. */
function statusOf(e: unknown, raw: string): number | undefined {
  const s = (e as { customErrorData?: { status?: unknown } } | null)?.customErrorData?.status;
  if (typeof s === "number") return s;
  const m = /\[(\d{3})\b/.exec(raw);
  return m ? Number(m[1]) : undefined;
}

/**
 * The ONE place a failure becomes words. `valuesTask` is true when the prompt carried a person's values, so a missing
 * local model is the device-only case (there is no cloud fallback by law), never a generic error.
 */
export function toAiError(e: unknown, valuesTask = false): AiError {
  if (e instanceof AiError) return e;
  if (e instanceof AgentStop) return new AiError(AGENT_FAILURE[e.kind]);
  const raw = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
  const code = (e as { code?: unknown } | null)?.code;
  const status = statusOf(e, raw);
  const noLocalModel = /on-device model is not available|LanguageModel API not available|ONLY_ON_DEVICE/i.test(raw);
  if (noLocalModel || (valuesTask && code === "unsupported")) return new AiError("device-only");
  if (code === "api-not-enabled") return new AiError("other"); // the project's set-up, not the app's identity
  if (status === 401 || status === 403 || /app ?check/i.test(raw)) return new AiError("not-genuine");
  if ((status !== undefined && (status === 429 || status >= 500)) || isTransient(e) || (e instanceof Error && e.name === "AbortError")) {
    return new AiError("busy");
  }
  return new AiError("other");
}

/** The words to show for any error from `run()`. Surfaces call this instead of reading `e.message`. */
export function aiWords(e: unknown): string {
  return toAiError(e).message;
}

/** One part of a prompt: text, or an image the person chose (a letter photo). On device only JPEG and PNG are taken
 *  (engine LETTER_IMAGE_TYPES); `data` is base64 without the `data:` prefix. */
export type AiPart = { text: string } | { inlineData: { mimeType: string; data: string } };

/**
 * Spark hackathon-eligibility (contract; WP2 implements). Options on one run:
 * - `place: "device"` narrows the task to the device (only_on_device, no cloud configuration). Always allowed.
 * - `place: "cloud"` sends a page or structure task to the cloud (only_in_cloud) after the person said yes on screen
 *   (the letter's "Send this photo to the cloud"). Refused for a values task and in the on-device-only build.
 * - `onText` streams: called with the whole reply text so far as it grows (generateContentStream, on device or in the
 *   cloud). The returned `data` is still the finished answer, parsed exactly as without streaming.
 */
export interface RunOptions {
  place?: "device" | "cloud";
  onText?: (soFar: string) => void;
  /** Called while the run is still working, once where it works is known for sure: the router pinned it (device only,
   *  cloud only), the agent took it, or the local model's state settles a device-first task. Never called on a guess;
   *  a later call (the agent handed it back) replaces an earlier one. The result's `source` stays the authority. */
  onPlace?: (place: WorkPlace) => void;
}

/** Where a run is working before its answer arrives (the loading line): the chip says where it RAN, afterwards. */
export type WorkPlace = "device" | "cloud" | "agent";

/**
 * Where a run with this router mode works, when that is certain before it answers. `model` is the local model's state
 * for this prompt. A device-first task works on the device only when the model is ready (else the SDK goes to the
 * cloud); a cloud-first task works in the cloud first. Null when it cannot be told.
 */
export function placeOf(mode: string, model: LocalModelState | null): WorkPlace | null {
  if (mode === "only_on_device") return "device";
  if (mode === "only_in_cloud" || mode === "prefer_in_cloud") return "cloud";
  if (mode === "prefer_on_device" && model) return model === "available" ? "device" : "cloud";
  return null;
}

/** The source chip's reason for a run the person sent to the cloud themselves (the letter's "Send this photo to the
 *  cloud"): what they chose is what was sent, so the Sieve's "not your own details" sentence would be untrue here. */
export const CONSENTED_CLOUD_REASON = "Read in the cloud because you chose to send it. Only what you chose was sent, for this one reading.";

/** What a task was made from: the dev fake AI reads it, and the agent's door checks an answer against it. */
export type RunContext = import("./dev/fake-ai").FakeContext & { readerLang?: string; kinds?: readonly string[] };

/** True when an AI result can be made here at all: Firebase is set up, the dev fake AI runs, or the agent does it. */
export function aiAvailable(agentActive = agentQueue.active()): boolean {
  return isFirebaseConfigured() || import.meta.env.DEV || agentActive;
}

/**
 * Run one task. `schema` is a JSON Schema: it constrains the on-device model (`responseConstraint`) and the cloud
 * model (`responseJsonSchema`). With `schema === null` the reply is plain text and `data` is that string.
 * Every failure leaves here as an `AiError` in plain words; the raw error goes to the console only.
 *
 * When the person chose "My agent" and the helper program is connected, a page or structure task with a door goes to
 * the agent's work queue instead (source "agent"). A values task never does: it stays on the device.
 */
export async function run<T = unknown>(task: Task, prompt: string | AiPart[], schema: object | null, devContext: RunContext = {}, opts: RunOptions = {}): Promise<RunResult<T>> {
  try {
    // The agent reads text only: a prompt with a photo in it never goes there (it could not see the photo). Its
    // answers arrive whole, so `onText` is not called on this path.
    if (agentQueue.active() && !hasImage(prompt) && engine.route(task).promptClass !== "values" && engine.agentCanDo(task)) {
      const started = performance.now();
      opts.onPlace?.("agent");
      const out = await agentQueue.post(task, typeof prompt === "string" ? prompt : textOf(prompt), schema, devContext);
      if (out.kind === "answer") return { data: out.data as T, source: "agent", ms: Math.round(performance.now() - started), reason: AGENT_REASON };
      // The person pressed "Use Distill's AI instead": the usual way, below.
    }
    return await runRaw<T>(task, prompt, schema, devContext, opts);
  } catch (e) {
    const err = toAiError(e, isOnDeviceOnlyBuild() || opts.place === "device" || engine.route(task).promptClass === "values");
    if (err !== e) console.warn(`[distill] AI task "${task}" failed (${err.kind}):`, e);
    throw err;
  }
}

/** The text parts of a prompt, joined (the agent's queue and the fake AI take text only). */
function textOf(parts: readonly AiPart[]): string {
  return parts.map((p) => ("text" in p ? p.text : "")).filter(Boolean).join("\n");
}

function hasImage(prompt: string | readonly AiPart[]): boolean {
  return typeof prompt !== "string" && prompt.some((p) => "inlineData" in p);
}

/** What the on-device session must accept for a prompt with an image (the SDK's own default adds `languages: ["en"]`
 *  to the text entry; a letter's text is in any language). */
const IMAGE_INPUTS = [{ type: "text" }, { type: "image" }] as const;
const TEXT_INPUTS = [{ type: "text" }] as const;

async function runRaw<T>(task: Task, prompt: string | AiPart[], schema: object | null, devContext: import("./dev/fake-ai").FakeContext, opts: RunOptions = {}): Promise<RunResult<T>> {
  const started = performance.now();
  const onDeviceOnly = isOnDeviceOnlyBuild();
  const image = hasImage(prompt);

  // The cloud on request is for page and structure tasks only, and never in the build that has no cloud at all.
  if (opts.place === "cloud") {
    if (engine.route(task).promptClass === "values") {
      throw new Error(`place "cloud" asked for the values task "${task}"; refusing to send it anywhere but the device.`);
    }
    if (onDeviceOnly) throw new AiError("needs-cloud");
  }

  if (import.meta.env.DEV && !isFirebaseConfigured()) {
    const fake = await import("./dev/fake-ai");
    // The fake's chip says on this device unless the run was placed in the cloud; its loading line says the same.
    opts.onPlace?.(opts.place === "cloud" ? "cloud" : "device");
    await fake.fakeDelay(globalThis.location?.search);
    const r = fake.fakeRun(task, devContext, new URLSearchParams(globalThis.location?.search ?? "").get("aifail"));
    if (opts.onText) await fake.fakeStream(r, opts.onText);
    const source: InferenceSource = opts.place === "cloud" ? "in_cloud" : "on_device";
    const cause = opts.place === "cloud" ? CONSENTED_CLOUD_REASON : causeOf(source, engine.route(task).mode, await localModelState({ image }));
    return { data: r as T, source, ms: Math.round(performance.now() - started), reason: `${cause ?? engine.route(task).reason} (Fake AI, dev only)` };
  }

  const services = await getFirebase();
  if (!services) throw new NotConfiguredError();

  // A task the Sieve keeps in the cloud whatever is configured (the web check) has no on-device form: say so plainly.
  if (onDeviceOnly && engine.route(task).mode === "only_in_cloud") throw new AiError("needs-cloud");
  // The on-device-only build, and a run the caller placed on the device, ask the Sieve for only_on_device (its words
  // say so on hover); a run placed in the cloud asks for only_in_cloud; otherwise Remote Config decides.
  const placedOnDevice = onDeviceOnly || opts.place === "device";
  const configured = placedOnDevice ? VALUES_TASK_MODE : opts.place === "cloud" ? "only_in_cloud" : remoteValue(services, "inference_mode");
  const decision = await engine.route(task, configured);
  const isValues = decision.promptClass === "values";
  const pinned = isValues || placedOnDevice;
  const mode = pinned ? VALUES_TASK_MODE : decision.mode;
  if (pinned && decision.mode !== VALUES_TASK_MODE) {
    throw new Error(`Sieve routed a device-only task to ${decision.mode}; refusing to send it anywhere but the device.`);
  }
  // ONLY_ON_DEVICE alone does not keep a prompt on the device: when the browser has no LanguageModel at all, the SDK
  // builds no on-device adapter and sends EVERY mode to the cloud (@firebase/ai 13.4.0 chromeAdapterFactory returns
  // undefined -> callCloudOrDevice -> inCloudCall). So the law is enforced here, before a model object exists.
  if (pinned && typeof LanguageModel === "undefined") throw new AiError("device-only");
  // The on-device model takes JPEG and PNG only (the SDK's ChromeAdapter refuses the rest); say so before sending.
  if (image && mode === VALUES_TASK_MODE && typeof prompt !== "string") {
    const other = prompt.find((p) => "inlineData" in p && !(LETTER_IMAGE_TYPES as readonly string[]).includes(p.inlineData.mimeType));
    if (other && "inlineData" in other) throw new Error(`The model on this device takes JPEG or PNG images, not ${other.inlineData.mimeType}.`);
  }
  // The on-device-only build also refuses a model that is not ready yet: the SDK would start a download in the middle
  // of a task. The model card offers the download instead.
  if (onDeviceOnly && (await localModelState({ image })) !== "available") throw new AiError("device-only");

  // expectedInputs is ALWAYS set. Left unset, @firebase/ai 3.1.0 asks Chrome for text + IMAGE input on every on-device
  // session (index.esm.js defaultExpectedInputs), so on a Chrome without multimodal input a plain text task reads the
  // model as unavailable: ONLY_ON_DEVICE fails and PREFER_ON_DEVICE quietly goes to the cloud. A text prompt asks for
  // text only; only a prompt with an image part asks for image input.
  const onDeviceParams: OnDeviceParams = {
    createOptions: { expectedInputs: (image ? IMAGE_INPUTS : TEXT_INPUTS).map((x) => ({ ...x })) },
    ...(schema ? { promptOptions: { responseConstraint: schema } } : {}),
  };

  const model = getGenerativeModel(
    services.ai,
    {
      // The engine's mode strings are the SDK's InferenceMode strings, exactly.
      mode: mode as SdkMode,
      onDeviceParams,
      // A values task (and every task in the on-device-only build) has no cloud configuration at all, so there is
      // nothing to fall back to.
      inCloudParams: pinned
        ? undefined
        : {
            model: remoteValue(services, "cloud_model"),
            generationConfig: schema
              ? { responseMimeType: "application/json", responseJsonSchema: schema as { [k: string]: unknown } }
              : undefined,
          },
    },
    // The SDK's default is 180 s, which a person reads as a frozen screen. Measured 2026-11-17 on the live app: the
    // wizard answers in 3-8 s, and a "high demand" 500 left Wayfill on "Reading the form..." for over a minute.
    { timeout: CLOUD_TIMEOUT_MS },
  );

  // The loading line's place: said at once when the router pinned it, else when the local model's state settles it,
  // and never once the answer is in (the chip takes over).
  let answered = false;
  if (opts.onPlace) {
    const onPlace = opts.onPlace;
    const now = placeOf(mode, null);
    if (now) onPlace(now);
    else if (mode === "prefer_on_device") {
      void localModelState({ image }).then((m) => { const p = placeOf(mode, m); if (p && !answered) onPlace(p); }, () => undefined);
    }
  }
  const request = prompt as string | Part[];
  const { text, inferenceSource } = opts.onText
    ? await streamText(() => model.generateContentStream(request), opts.onText)
    : await withRetry(() => model.generateContent(request)).then((r) => ({ text: r.response.text(), inferenceSource: r.response.inferenceSource }));
  answered = true;
  const data = (schema ? JSON.parse(stripFence(text)) : text) as T;
  const source = sourceOf(inferenceSource, decision, mode);
  // Why it ran THERE, this time (the chip's reason), when the router could have placed it either way. Read after the
  // run, on this device only: the model state is never part of a prompt.
  const cause = opts.place === "cloud" ? CONSENTED_CLOUD_REASON
    : causeOf(source, mode, source === "in_cloud" && mode === "prefer_on_device" ? await localModelState({ image }) : "available");
  return { data, source, ms: Math.round(performance.now() - started), reason: cause ?? decision.reason };
}

/**
 * The source chip's reason for one run: the CAUSE of where it ran ("Ran in the cloud: the model on this device is not
 * downloaded yet"), not the routing policy. Only for a task the router could place either way (prefer_on_device,
 * prefer_in_cloud); a pinned task keeps the Sieve's own sentence, which already is its cause (null here).
 */
export function causeOf(source: InferenceSource, mode: string, model: LocalModelState): string | null {
  if (mode === "prefer_on_device") {
    if (source === "on_device") return "Ran on this device. Nothing was sent.";
    if (source !== "in_cloud") return null;
    const why: Record<LocalModelState, string> = {
      unavailable: "this browser has no built-in model",
      downloadable: "the model on this device is not downloaded yet",
      downloading: "the model on this device is still downloading",
      available: "the model on this device could not do this task",
    };
    return `Ran in the cloud: ${why[model]}. The page text was sent, not your own details.`;
  }
  if (mode === "prefer_in_cloud") {
    if (source === "in_cloud") return "Ran in the cloud, as this copy of Distill is set to. The page text was sent, not your own details.";
    if (source === "on_device") return "Ran on this device: the cloud was not available. Nothing was sent.";
  }
  return null;
}

type StreamStart = () => Promise<{
  stream: AsyncIterable<{ text(): string }>;
  response: Promise<{ text(): string; inferenceSource?: string }>;
}>;

/**
 * Streams one answer: `onText` gets the whole text so far after each chunk; the finished text and the source the SDK
 * reported on the final response come back. The one transient retry covers only the start: the SDK's
 * generateContentStream resolves once the first chunk is read and before any reaches `onText`, so a failure there was
 * never shown. A stream that breaks after a chunk was shown is not replayed (a person would see it start over).
 */
export async function streamText(start: StreamStart, onText: (soFar: string) => void): Promise<{ text: string; inferenceSource?: string }> {
  const result = await withRetry(start);
  // A broken stream rejects both the loop below and `response`; the loop's error is the one that surfaces.
  result.response.catch(() => undefined);
  let soFar = "";
  for await (const chunk of result.stream) {
    const piece = chunk.text();
    if (!piece) continue;
    soFar += piece;
    onText(soFar);
  }
  const final = await result.response;
  return { text: soFar, inferenceSource: final.inferenceSource };
}

// ---- grounded in Google Search (round 2: the web check) ----------------------------------------------------------

/** A web page the search behind a grounded answer used, as the service reported it (untrusted until a door). */
export interface GroundingSource { title: string; url: string }

export interface GroundedResult<T> extends RunResult<T> {
  /** From `candidates[0].groundingMetadata.groundingChunks[].web`: the service's own search results, never the
   *  model's text. A door (parseCheck) still checks them. */
  grounding: GroundingSource[];
  /** The searches the service ran, for a "search it yourself" link. */
  queries: string[];
  /** Google's Search Suggestions markup (`groundingMetadata.searchEntryPoint.renderedContent`), which Google's terms
   *  ask an app to show beside a grounded answer. Untrusted HTML: only ever shown inside a sealed-off frame (no
   *  scripts, no same origin: the extension's SearchSuggestions), never put into a surface's own DOM. Omitted when
   *  the answer has none or the door refused it (then `entryRefused`). */
  entryPoint?: string;
  /** The answer carried a searchEntryPoint the door refused (not a string, empty, or over ENTRY_POINT_MAX). */
  entryRefused?: true;
}

/** The largest Search Suggestions markup the door accepts, in characters. Google's is a few kilobytes of HTML and CSS
 *  (a logo and a row of search chips); anything far larger is not that, and is left out. */
export const ENTRY_POINT_MAX = 32_000;

/**
 * The door for `searchEntryPoint`: only a `renderedContent` that is a non-empty string of at most ENTRY_POINT_MAX
 * characters passes, unchanged (Google's terms ask for it as it is). Anything else there is refused and counted; an
 * answer with no entry point is neither.
 */
export function entryPointOf(meta: unknown): { entryPoint?: string; entryRefused?: true } {
  const sep = (meta as { searchEntryPoint?: unknown } | null | undefined)?.searchEntryPoint;
  if (sep === undefined || sep === null) return {};
  const html = typeof sep === "object" ? (sep as { renderedContent?: unknown }).renderedContent : sep;
  if (html === undefined) return {};
  if (typeof html !== "string" || !html.trim() || html.length > ENTRY_POINT_MAX) return { entryRefused: true };
  return { entryPoint: html };
}

/** The model reply as JSON, leniently: a fence or words around it are tolerated. Unparseable text comes back as the
 *  text itself, for the door to refuse (with the search tool on, a JSON schema cannot be relied on). */
export function lenientJson(text: string): unknown {
  const t = stripFence(text);
  try { return JSON.parse(t); } catch { /* below */ }
  const start = t.indexOf("{");
  const end = t.lastIndexOf("}");
  if (start >= 0 && end > start) {
    try { return JSON.parse(t.slice(start, end + 1)); } catch { /* below */ }
  }
  return text;
}

type GroundingShape = { groundingChunks?: { web?: { uri?: string; title?: string; domain?: string } }[]; webSearchQueries?: string[] } | undefined;

/** The grounding sources, searches and Search Suggestions of a response (`candidates[0].groundingMetadata`). */
export function groundingOf(response: { candidates?: { groundingMetadata?: unknown }[] }): Pick<GroundedResult<unknown>, "grounding" | "queries" | "entryPoint" | "entryRefused"> {
  const meta = response.candidates?.[0]?.groundingMetadata as GroundingShape;
  const grounding = (meta?.groundingChunks ?? []).flatMap((c) => {
    const w = c?.web;
    if (!w || typeof w.uri !== "string") return [];
    return [{ url: w.uri, title: typeof w.title === "string" && w.title ? w.title : typeof w.domain === "string" ? w.domain : "" }];
  });
  const queries = (meta?.webSearchQueries ?? []).filter((q): q is string => typeof q === "string").slice(0, 3);
  return { grounding, queries, ...entryPointOf(meta) };
}

/**
 * Run one task with Google Search grounding on the cloud model (the web check). Only a task the Sieve routes
 * only_in_cloud may come here, and never a values task. The on-device-only build refuses before anything exists, in
 * plain words. `prompt` asks for JSON in words: no response schema is set, because the search tool and a JSON schema
 * do not combine on every model; the reply is parsed leniently and a door checks it.
 */
export async function runGrounded<T = unknown>(task: Task, prompt: string, devContext: RunContext = {}): Promise<GroundedResult<T>> {
  try {
    if (isOnDeviceOnlyBuild()) throw new AiError("needs-cloud");
    const decision = engine.route(task);
    if (decision.promptClass === "values" || decision.mode !== "only_in_cloud") {
      throw new Error(`runGrounded: task "${task}" is not a cloud-only page task; refusing to send it.`);
    }
    const started = performance.now();

    if (import.meta.env.DEV && !isFirebaseConfigured()) {
      const fake = await import("./dev/fake-ai");
      await fake.fakeDelay(globalThis.location?.search);
      const data = fake.fakeRun(task, devContext, new URLSearchParams(globalThis.location?.search ?? "").get("aifail")) as T;
      const g = fake.fakeGrounding();
      return { data, grounding: g.grounding, queries: g.queries, ...entryPointOf(g), source: "in_cloud", ms: Math.round(performance.now() - started), reason: `${decision.reason} (Fake AI, dev only)` };
    }

    const services = await getFirebase();
    if (!services) throw new NotConfiguredError();
    const model = getGenerativeModel(
      services.ai,
      { mode: "only_in_cloud", inCloudParams: { model: remoteValue(services, "cloud_model"), tools: [{ googleSearch: {} }] } },
      { timeout: CLOUD_TIMEOUT_MS },
    );
    const result = await withRetry(() => model.generateContent(prompt));
    const text = result.response.text();
    return {
      data: lenientJson(text) as T,
      ...groundingOf(result.response),
      source: sourceOf(result.response.inferenceSource, decision, "only_in_cloud"),
      ms: Math.round(performance.now() - started),
      reason: decision.reason,
    };
  } catch (e) {
    const err = toAiError(e);
    if (err !== e) console.warn(`[distill] grounded AI task "${task}" failed (${err.kind}):`, e);
    throw err;
  }
}

const CLOUD_TIMEOUT_MS = 25_000;
const RETRY_DELAY_MS = 1_500;

/** A transient cloud failure (overload, rate limit, timeout) earns ONE retry; anything else surfaces at once. */
export function isTransient(e: unknown): boolean {
  const m = e instanceof Error ? e.message : String(e);
  return /\[(429|500|502|503|504)\b|high demand|overloaded|timed? ?out|timeout|aborted/i.test(m);
}

export async function withRetry<R>(call: () => Promise<R>, delayMs = RETRY_DELAY_MS): Promise<R> {
  try {
    return await call();
  } catch (e) {
    if (!isTransient(e)) throw e;
    await new Promise((r) => setTimeout(r, delayMs));
    return call();
  }
}

function stripFence(text: string): string {
  return text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
}

/** The SDK reports the source on the response. If an older runtime omits it, say only what the mode proves. */
function sourceOf(reported: string | undefined, decision: RouteDecision, mode: string): InferenceSource {
  if (reported === "on_device" || reported === "in_cloud") return reported;
  if (mode === VALUES_TASK_MODE) return "on_device";
  void decision;
  return "in_cloud"; // the cautious claim when the runtime did not say
}

// ---- local model state -------------------------------------------------------------------------------------------

/** `image: true` asks whether the local model takes an image prompt (the letter photo). Without Chrome's multimodal
 *  input the availability call throws or answers "unavailable"; both read as "unavailable". */
export async function localModelState(opts: { image?: boolean } = {}): Promise<LocalModelState> {
  if (import.meta.env.DEV && !isFirebaseConfigured() && new URLSearchParams(location.search).has("model")) {
    return (new URLSearchParams(location.search).get("model") as LocalModelState) ?? "unavailable";
  }
  if (typeof LanguageModel === "undefined") return "unavailable";
  try {
    const state = opts.image
      ? await LanguageModel.availability({ expectedInputs: [{ type: "image" }] })
      : await LanguageModel.availability();
    return isModelState(state) ? state : "unavailable";
  } catch {
    return "unavailable";
  }
}

function isModelState(s: unknown): s is LocalModelState {
  return s === "available" || s === "downloadable" || s === "downloading" || s === "unavailable";
}

/** Starts the model download (needs a user gesture). Resolves when the download (or the create call) settles. */
export async function downloadLocalModel(onProgress: (fraction: number) => void): Promise<void> {
  if (typeof LanguageModel === "undefined") return;
  // The SDK path is first because the model lifecycle runs through Firebase AI Logic (initializeDeviceModel).
  try {
    const services = isFirebaseConfigured() ? await getFirebase() : null;
    if (services) {
      await getGenerativeModel(services.ai, { mode: "only_on_device" }).initializeDeviceModel(onProgress);
      return;
    }
  } catch (e) {
    console.warn("[distill] the AI Logic model download failed; starting it directly:", e);
  }
  const session = await LanguageModel.create({
    monitor(m) {
      m.addEventListener("downloadprogress", (e) => onProgress((e as Event & { loaded: number }).loaded));
    },
  });
  session.destroy();
}
