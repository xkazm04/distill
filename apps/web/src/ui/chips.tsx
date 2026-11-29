import { useEffect, useId, useState } from "react";
import type { InferenceSource } from "@distill/engine";
import { isOnDeviceOnlyBuild, ON_DEVICE_ONLY_NOTE, toAiError } from "../ai";
import { appCheckMode, isFirebaseConfigured } from "../firebase";
import { agentQueue, useAgentActive, useAgentQueue, type AgentQueue, type AiProvider } from "./agentQueue";
import type { LocalModel } from "./useLocalModel";

export interface AiMeta { source: InferenceSource; reason: string; ms: number }

const SOURCE_LABEL: Record<InferenceSource, string> = {
  on_device: "On this device",
  in_cloud: "In the cloud",
  agent: "Made by your agent",
};

/**
 * Where an AI result ran (device: round mark, cloud: diamond, agent: square). A button: the reason (why it ran
 * there) shows on hover and keyboard focus, and pressing it (a tap on a phone, Enter or Space) pins it open or shut;
 * Escape and leaving it close it. The label is always visible; the reason is its description.
 */
export function SourceChip({ meta }: { meta: AiMeta }) {
  const label = SOURCE_LABEL[meta.source];
  const tipId = useId();
  // undefined: follow hover and keyboard focus; true / false: the person pinned it open or shut.
  const [open, setOpen] = useState<boolean | undefined>(undefined);
  return (
    <span className="chip-wrap">
      <button type="button" className={`chip chip-${meta.source}`} title={meta.reason} aria-label={label}
        aria-describedby={tipId} aria-expanded={open === true} data-testid="source-chip"
        onClick={() => setOpen((o) => !o)} onBlur={() => setOpen(undefined)}
        onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
        {label}
      </button>
      <span id={tipId} className="chip-tip" role="tooltip" data-testid="source-reason" data-open={open === undefined ? undefined : String(open)}>
        {meta.reason} ({(meta.ms / 1000).toFixed(1)} s)
      </span>
    </span>
  );
}

/**
 * A failed AI call, in the router's plain words (never the raw error), with "Try again" when trying again can help.
 * `after` says what the person sees instead, for example "Showing the page as written."
 */
export function AiProblem({ error, after, onRetry }: { error: unknown; after?: string; onRetry?: () => void }) {
  const ai = toAiError(error);
  return (
    <p className="notice notice-warn" role="alert" data-testid="ai-problem" data-kind={ai.kind}>
      {ai.message}{after ? ` ${after}` : ""}
      {ai.retry && onRetry && (
        <>{" "}<button type="button" className="btn btn-sm" onClick={onRetry} data-testid="ai-retry">Try again</button></>
      )}
    </p>
  );
}

const MODEL_TEXT: Record<string, string> = {
  checking: "Checking the model on this device",
  unavailable: "No model on this device",
  downloadable: "Model on this device: ready to download",
  downloading: "Model on this device: downloading",
  available: "Model on this device: ready",
};

const PROVIDERS: { value: AiProvider; label: string; hint: string }[] = [
  { value: "distill", label: "Distill", hint: "" },
  { value: "agent", label: "My agent", hint: "Claude Code or agy" },
];

/**
 * "Who does the AI work": Distill's own AI, or the person's agent over the helper program. Offered only while the
 * helper program is connected. Values tasks (suggest, check) stay on this device whatever is chosen.
 */
export function ProviderChoice({ queue = agentQueue }: { queue?: AgentQueue }) {
  const { connected, provider } = useAgentQueue(queue);
  if (!connected) return null;
  const distillHint = isOnDeviceOnlyBuild() ? "this device only" : "this device first, then the cloud";
  return (
    <fieldset className="ws-provider" data-testid="ai-provider">
      <legend>Who does the AI work</legend>
      {PROVIDERS.map((p) => (
        <label key={p.value} className="choice">
          <input type="radio" name="distill-ai-provider" value={p.value} checked={provider === p.value}
            onChange={() => queue.setProvider(p.value)} data-testid={`ai-provider-${p.value}`} />
          {p.label} <small className="muted">({p.value === "distill" ? distillHint : p.hint})</small>
        </label>
      ))}
      {provider === "agent" && (
        <p className="ws-model-note" data-testid="ai-provider-note">
          Your agent gets the page text to work on. Suggestions and checks of your own answers stay on this device.
        </p>
      )}
    </fieldset>
  );
}

type AppCheckMode = Awaited<ReturnType<typeof appCheckMode>>;

/** How requests to the cloud prove they come from Distill (App Check), in the legend's words. The public extension
 *  build has no App Check and no cloud (the line is not shown there), and check:dist forbids any reCAPTCHA text in it,
 *  so that build carries only "off" (the comparison is replaced at build time and the other branch is dropped). */
export const APP_CHECK_WORDS: Record<AppCheckMode, string> = import.meta.env.VITE_EXT_VARIANT === "public"
  ? ({ off: "App Check off" } as Record<AppCheckMode, string>)
  : {
    recaptcha: "Verified with App Check (reCAPTCHA Enterprise)",
    debug: "Verified with App Check (debug token)",
    off: "App Check off",
  };

/** The App Check mode, once Firebase has started (null until then). */
export function useAppCheckMode(): AppCheckMode | null {
  const [mode, setMode] = useState<AppCheckMode | null>(null);
  useEffect(() => {
    let live = true;
    appCheckMode().then((m) => { if (live) setMode(m); }, () => { if (live) setMode("off"); });
    return () => { live = false; };
  }, []);
  return mode;
}

/** The local model and where results are made: the sidebar's model card. Keeps the page roles (--bg, --fg) whatever
 *  ground it sits on, so the device, cloud and agent colours keep their contrast in every theme. */
export function ModelCard({ model }: { model: LocalModel }) {
  const agentOn = useAgentActive();
  const appCheck = useAppCheckMode();
  const pct = model.state === "downloading" && model.progress !== null ? Math.round(model.progress * 100) : null;
  return (
    <section className="ws-model" aria-label="AI model" data-testid="model-state" data-state={model.state}>
      <p className="ws-model-status">
        <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="6" y="2.5" width="12" height="19" rx="2.5" /><path d="M10.5 18h3" /></svg>
        <span role="status">{MODEL_TEXT[model.state]}{pct !== null ? ` ${pct}%` : ""}</span>
      </p>
      {model.state === "downloading" && (pct !== null
        ? <progress className="ws-model-bar" max={100} value={pct} aria-label="Download progress" />
        : <span className="sk ws-model-wait" aria-hidden="true" />)}
      {model.state === "downloadable" && (
        <button type="button" className="btn btn-primary btn-sm" onClick={() => void model.download()}>Download the model</button>
      )}
      {isOnDeviceOnlyBuild() && !agentOn ? (
        <p className="ws-model-note" data-testid="device-only-build">{ON_DEVICE_ONLY_NOTE}</p>
      ) : (
        <ul className="ws-legend" aria-label="Where results are made">
          <li className="ws-legend-device"><i aria-hidden="true" />On this device</li>
          {!isOnDeviceOnlyBuild() && <li className="ws-legend-cloud"><i aria-hidden="true" />In the cloud</li>}
          {!isOnDeviceOnlyBuild() && appCheck && <li data-testid="app-check" data-mode={appCheck}>{APP_CHECK_WORDS[appCheck]}</li>}
          {agentOn && <li className="ws-legend-agent"><i aria-hidden="true" />Made by your agent</li>}
          <li>Each result shows where it ran.</li>
        </ul>
      )}
      <ProviderChoice />
    </section>
  );
}

const MODEL_ROW: Record<string, string> = {
  checking: "checking",
  unavailable: "none on this device",
  downloadable: "not downloaded",
  downloading: "downloading",
  available: "ready",
};

/**
 * The sidebar's one status row for the local model: a dot and "On-device AI: ready | not downloaded | downloading 42% |
 * none on this device", with a small Download when it can be downloaded and the progress under it while it downloads.
 * Always visible (where it ran, and the local model state, while it matters); on the folded rail only the dot shows,
 * with the same words as its label.
 */
export function ModelRow({ model }: { model: LocalModel }) {
  const pct = model.state === "downloading" && model.progress !== null ? Math.round(model.progress * 100) : null;
  const words = `On-device AI: ${MODEL_ROW[model.state] ?? model.state}${pct !== null ? ` ${pct}%` : ""}`;
  return (
    <div className="ws-modelrow" data-testid="model-state" data-state={model.state} title={words}>
      <p className="ws-modelrow-line">
        <i className="ws-dot" data-state={model.state} aria-hidden="true" />
        <span role="status" className="ws-modelrow-text">{words}</span>
        {model.state === "downloadable" && (
          <button type="button" className="btn btn-sm ws-modelrow-dl" onClick={() => void model.download()} data-testid="model-download">Download</button>
        )}
      </p>
      {model.state === "downloading" && (pct !== null
        ? <progress className="ws-model-bar" max={100} value={pct} aria-label="Download progress" />
        : <span className="sk ws-model-wait" aria-hidden="true" />)}
    </div>
  );
}

/**
 * "Where results are made", folded away: the source marks (each result's chip already carries its shape and colour),
 * whether cloud requests are verified (App Check; not shown for a developer's debug token), and who does the AI work
 * while the helper program is connected. Keeps the page roles, so the device, cloud and agent inks keep their contrast
 * on the sidebar's ground.
 */
export function WhereResults() {
  const agentOn = useAgentActive();
  const appCheck = useAppCheckMode();
  return (
    <details className="ws-where" data-testid="where-results">
      <summary>Where results are made</summary>
      <div className="ws-where-body">
        {isOnDeviceOnlyBuild() && !agentOn ? (
          <p className="ws-model-note" data-testid="device-only-build">{ON_DEVICE_ONLY_NOTE}</p>
        ) : (
          <ul className="ws-legend" aria-label="Where results are made">
            <li className="ws-legend-device"><i aria-hidden="true" />On this device</li>
            {!isOnDeviceOnlyBuild() && <li className="ws-legend-cloud"><i aria-hidden="true" />In the cloud</li>}
            {agentOn && <li className="ws-legend-agent"><i aria-hidden="true" />Made by your agent</li>}
            <li>Each result shows where it ran.</li>
            {!isOnDeviceOnlyBuild() && appCheck && appCheck !== "debug" && <li data-testid="app-check" data-mode={appCheck}>{APP_CHECK_WORDS[appCheck]}</li>}
          </ul>
        )}
        <ProviderChoice />
      </div>
    </details>
  );
}

let toldDeveloper = false;

/** No AI in this copy. The person reads what that means for them; how to set it up is for developers (console, README). */
export function ConfigNotice() {
  const agentOn = useAgentActive();
  if (isFirebaseConfigured() || agentOn) return null; // with "My agent", the agent does the AI work
  if (!toldDeveloper) {
    toldDeveloper = true;
    console.info("[distill] Firebase is not configured (no VITE_FIREBASE_* values at build time), so AI features are off. See README.md.");
  }
  return (
    <p className="notice" role="status" data-testid="not-configured">
      AI features are off in this copy of Distill.<span className="ws-config-more"> You can still read the page and fill in the form yourself.</span>
    </p>
  );
}
