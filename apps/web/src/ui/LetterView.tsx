// Read a letter from a photo. The photo is read by the AI model on this device first (Firebase AI Logic, image part);
// the cloud is used only after the person says yes for THIS letter. The photo lives in memory only: never stored,
// never in Firestore, never in the URL. The model's answer passes one door (`parseLetter`) and is shown as text only.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { LetterRead, LocalModelState } from "@distill/engine";
import { downloadLocalModel, isOnDeviceOnlyBuild, localModelState, run, toAiError, type AiPart } from "../ai";
import { isFirebaseConfigured } from "../firebase";
import { photoToJpeg, PhotoError, type LetterPhoto } from "../photo";
import { AiProblem, ModelCard, SourceChip, type AiMeta } from "./chips";
import { loadLocalSettings } from "./data";
import { engine } from "./engine";
import type { LocalModel } from "./useLocalModel";

type Place = "device" | "cloud";

type Phase =
  | { kind: "preparing" }
  | { kind: "photo-error"; message: string }
  | { kind: "download" }
  | { kind: "consent" }
  | { kind: "no-cloud" }
  | { kind: "reading"; place: Place }
  | { kind: "error"; place: Place; error: unknown }
  | { kind: "done"; read: LetterRead; meta: AiMeta; place: Place };

/** A letter already read in this tab, by the photo it came from, so going back and forward does not send it again. */
const readings = new WeakMap<File, { read: LetterRead; meta: AiMeta; place: Place }>();

/** The Chrome setting that lets Gemini Nano read images (for people who want photos read on their own device). */
export const MULTIMODAL_FLAG = "chrome://flags/#prompt-api-for-gemini-nano-multimodal-input";

/** Whether this copy of Distill can send a photo to the cloud at all (after the person says yes). */
function cloudPossible(): boolean {
  return !isOnDeviceOnlyBuild() && isFirebaseConfigured();
}

const langName = (code: string): string => {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export interface LetterViewProps {
  /** The photo the person chose, held in memory only. */
  file: File;
  /** The reader's language; defaults to the reading language in this device's settings. */
  readerLang?: string;
  /** Back to where the person came from. Nothing is lost: the photo stays in memory and a reading is kept. */
  onBack: () => void;
  /** Read another letter (home, to choose a new photo). */
  onAnother: () => void;
}

export function LetterView({ file, readerLang = loadLocalSettings().readerLang, onBack, onAnother }: LetterViewProps) {
  const [preview, setPreview] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>(() => {
    const kept = readings.get(file);
    return kept ? { kind: "done", ...kept } : { kind: "preparing" };
  });
  const [modelState, setModelState] = useState<LocalModelState | "checking">("checking");
  const [progress, setProgress] = useState<number | null>(null);
  const [streamed, setStreamed] = useState("");
  const photo = useRef<LetterPhoto | null>(null);
  const runId = useRef(0);
  const live = useRef(true);

  // The thumbnail: an object URL of the photo, freed when the view closes.
  useEffect(() => {
    if (typeof URL.createObjectURL !== "function") return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    live.current = true;
    return () => { live.current = false; runId.current++; };
  }, []);

  const read = useCallback(async (place: Place) => {
    const p = photo.current;
    if (!p) return;
    const id = ++runId.current;
    setStreamed("");
    setPhase({ kind: "reading", place });
    const parts: AiPart[] = [{ text: engine.prompts.readLetterPhoto(readerLang) }, { inlineData: { mimeType: p.mimeType, data: p.data } }];
    try {
      const r = await run<unknown>("readLetter", parts, engine.schemas.letter, { readerLang }, {
        place,
        onText: (soFar) => { if (id === runId.current) setStreamed(engine.partialJsonString(soFar, "summary")); },
      });
      if (id !== runId.current) return;
      const done = { read: engine.parseLetter(r.data), meta: { source: r.source, reason: r.reason, ms: r.ms }, place };
      if (done.read.letter) readings.set(file, done);
      setPhase({ kind: "done", ...done });
    } catch (e) {
      if (id !== runId.current) return;
      // The device could not read it after all (no model for images): offer the cloud, with the person's yes.
      if (place === "device" && toAiError(e).kind === "device-only") {
        setPhase({ kind: cloudPossible() ? "consent" : "no-cloud" });
        return;
      }
      setPhase({ kind: "error", place, error: e });
    }
  }, [file, readerLang]);

  /** After the photo is ready: read it on the device when the device can, else ask before the cloud. */
  const start = useCallback(async () => {
    const state = await localModelState({ image: true });
    if (!live.current) return;
    setModelState(state);
    if (state === "available") void read("device");
    else if (state === "downloadable" || state === "downloading") setPhase({ kind: "download" });
    else setPhase({ kind: cloudPossible() ? "consent" : "no-cloud" });
  }, [read]);

  // On open: make the photo ready (scaled JPEG, in memory), then see what the device can do.
  useEffect(() => {
    if (readings.has(file)) return;
    let on = true;
    setPhase({ kind: "preparing" });
    photoToJpeg(file).then(
      (p) => { if (!on) return; photo.current = p; void start(); },
      (e: unknown) => { if (on) setPhase({ kind: "photo-error", message: e instanceof PhotoError ? e.message : "Distill could not open this photo." }); },
    );
    return () => { on = false; };
  }, [file, start]);

  // While the model downloads, look again now and then; once it is ready, read the letter on the device.
  useEffect(() => {
    if (phase.kind !== "download" || modelState !== "downloading" || progress !== null) return;
    const t = setInterval(() => {
      void localModelState({ image: true }).then((s) => {
        if (!live.current) return;
        setModelState(s);
        if (s === "available") void read("device");
      });
    }, 3000);
    return () => clearInterval(t);
  }, [phase.kind, modelState, progress, read]);

  const model: LocalModel = {
    state: modelState,
    progress,
    refresh: async () => { setModelState(await localModelState({ image: true })); },
    // The download needs the person's click (Chrome asks for a gesture). When it ends, the letter is read here.
    download: async () => {
      setModelState("downloading");
      setProgress(0);
      try {
        await downloadLocalModel(setProgress);
      } catch (e) {
        console.warn("[distill] the model download failed:", e);
      } finally {
        setProgress(null);
      }
      if (!live.current) return;
      const s = await localModelState({ image: true });
      setModelState(s);
      if (s === "available") void read("device");
    },
  };

  return (
    <main className="work letter" data-testid="letter-view">
      <p className="topbar"><button type="button" className="back-link" onClick={onBack}><span aria-hidden="true">‹</span> Back</button></p>
      <h1>Your letter</h1>
      <div className="letter-grid">
        <figure className="letter-photo">
          {preview ? <img src={preview} alt="The photo of your letter" data-testid="letter-thumb" /> : <span className="sk letter-photo-wait" aria-hidden="true" />}
        </figure>
        <section className="letter-result" aria-live="polite" aria-busy={phase.kind === "reading" || phase.kind === "preparing"}>
          <Result phase={phase} streamed={streamed} model={model} modelState={modelState} onRead={(p) => void read(p)} onConsent={() => setPhase({ kind: "consent" })}
            onBack={onBack} onAnother={onAnother} />
        </section>
      </div>
    </main>
  );
}

interface ResultProps {
  phase: Phase;
  streamed: string;
  model: LocalModel;
  /** What the device's model can do, so the consent says the same thing the download offer said a click before. */
  modelState: LocalModelState | "checking";
  onRead: (place: Place) => void;
  onConsent: () => void;
  onBack: () => void;
  onAnother: () => void;
}

function Result({ phase, streamed, model, modelState, onRead, onConsent, onBack, onAnother }: ResultProps) {
  const another = <button type="button" className="btn" onClick={onAnother} data-testid="letter-another">Read another letter</button>;
  switch (phase.kind) {
    case "preparing":
      return <Waiting words="Getting the photo ready..." />;

    case "photo-error":
      return (
        <>
          <p className="notice notice-warn" role="alert" data-testid="photo-error">{phase.message}</p>
          <p className="letter-buttons">{another}</p>
        </>
      );

    case "download":
      return (
        <div className="letter-panel" data-testid="letter-download">
          <p>This device can read the photo with its own AI once the model is downloaded. The photo then stays on this device.</p>
          <ModelCard model={model} />
          {cloudPossible() && (
            <p><button type="button" className="btn btn-quiet" onClick={onConsent} data-testid="letter-cloud-instead">Or send this photo to the cloud</button></p>
          )}
        </div>
      );

    case "consent":
      return (
        <div className="letter-panel letter-consent" data-testid="letter-consent">
          <h2>Read it in the cloud?</h2>
          <p>
            {modelState === "downloadable" || modelState === "downloading"
              ? "Reading on this device needs the model first. Or you can send this photo to the cloud to read it now."
              : "This device cannot read photos with its own AI. You can send this photo to the cloud to read it."}{" "}
            It will contain what the letter shows: names, addresses, amounts.
          </p>
          <p className="letter-buttons">
            <button type="button" className="btn btn-primary" onClick={() => onRead("cloud")} data-testid="letter-send-cloud">Send this photo to the cloud</button>
            <button type="button" className="btn" onClick={onBack} data-testid="letter-not-now">Not now</button>
          </p>
          <FlagHint />
        </div>
      );

    case "no-cloud":
      return (
        <div className="letter-panel" data-testid="letter-no-cloud">
          <p className="notice" role="status">
            {!isFirebaseConfigured() && !isOnDeviceOnlyBuild()
              ? "AI features are off in this copy of Distill, so it cannot read photos."
              : "This device cannot read photos with its own AI yet, and this version of Distill does not send photos to the cloud."}
          </p>
          <FlagHint />
          <p className="letter-buttons"><button type="button" className="btn" onClick={onBack}>Back</button></p>
        </div>
      );

    case "reading":
      return (
        <div className="letter-panel" data-testid="letter-reading">
          <p className="letter-status" role="status">{phase.place === "device" ? "Reading on this device..." : "Reading in the cloud..."}</p>
          {streamed
            ? <p className="letter-summary letter-preview" data-testid="letter-preview">{streamed}</p>
            : <div className="sk-para" aria-hidden="true"><span className="sk" /><span className="sk" /><span className="sk" /></div>}
        </div>
      );

    case "error":
      return (
        <div className="letter-panel">
          <AiProblem error={phase.error} onRetry={() => onRead(phase.place)} />
          <p className="letter-buttons">
            <button type="button" className="btn" onClick={onBack}>Back</button>
          </p>
        </div>
      );

    case "done":
      return <Reading read={phase.read} meta={phase.meta} onRetry={() => onRead(phase.place)} another={another} />;
  }
}

function Waiting({ words }: { words: string }) {
  return (
    <div className="letter-panel">
      <p className="letter-status" role="status">{words}</p>
      <div className="sk-para" aria-hidden="true"><span className="sk" /><span className="sk" /></div>
    </div>
  );
}

/** The developer's way to read photos on the device, behind a disclosure: a Chrome setting, not end-user words. */
function FlagHint() {
  return (
    <details className="muted letter-hint" data-testid="letter-flag-hint">
      <summary>Read photos on this device instead</summary>
      <p>Chrome reads photos with its own AI when the setting <code>{MULTIMODAL_FLAG}</code> is turned on.</p>
    </details>
  );
}

function Reading({ read, meta, onRetry, another }: { read: LetterRead; meta: AiMeta; onRetry: () => void; another: ReactNode }) {
  const { letter, dropped } = read;
  const left = dropped > 0 && (
    <p className="muted" data-testid="letter-dropped">{plural(dropped, "part of the answer was", "parts of the answer were")} left out.</p>
  );
  if (!letter) {
    return (
      <div className="letter-panel">
        <p className="result-meta"><SourceChip meta={meta} /></p>
        <p className="notice notice-warn" role="alert" data-testid="letter-refused">
          Distill could not read this letter from the photo. Try a sharper photo of the whole page, flat and in good light.
        </p>
        {left}
        <p className="letter-buttons">
          <button type="button" className="btn" onClick={onRetry}>Try again</button>
          {another}
        </p>
      </div>
    );
  }
  // What the person must act on leads (deadline, amount), then what to do; who sent it and about what are quiet.
  const key: [string, string | undefined, string][] = [
    ["Deadline", letter.deadline, "deadline"],
    ["Amount due", letter.amountDue, "amount"],
  ];
  const about: [string, string | undefined, string][] = [
    ["From", letter.sender, "sender"],
    ["About", letter.subject, "subject"],
  ];
  const shown = (rows: [string, string | undefined, string][]) => rows.filter(([, v]) => v);
  return (
    <article className="letter-panel letter-read" data-testid="letter-read">
      <p className="result-meta">
        <SourceChip meta={meta} />
        {letter.lang && <span className="muted">Written in {langName(letter.lang)}</span>}
      </p>
      <p className="letter-summary" data-testid="letter-summary">{letter.summary}</p>
      {shown(key).length > 0 && (
        <dl className="letter-key">
          {shown(key).map(([label, v, id]) => (
            <div key={id} className={`letter-fact letter-fact-${id}`}>
              <dt>{label}</dt>
              <dd data-testid={`letter-${id}`}>{v}</dd>
            </div>
          ))}
        </dl>
      )}
      <h2>What to do</h2>
      {letter.actions.length ? (
        <ol className="letter-actions" data-testid="letter-actions">
          {letter.actions.map((a, i) => (
            <li key={i}>
              <span>{a.what}</span>
              {a.by && <span className="letter-by">By {a.by}</span>}
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted">The reading found nothing you have to do.</p>
      )}
      {shown(about).length > 0 && (
        <dl className="letter-about">
          {shown(about).map(([label, v, id]) => (
            <div key={id}>
              <dt>{label}</dt>
              <dd data-testid={`letter-${id}`}>{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {left}
      <p className="muted letter-check">An AI read this from a photo. Check the dates and amounts against the letter before you act.</p>
      <p className="letter-buttons">{another}</p>
    </article>
  );
}
