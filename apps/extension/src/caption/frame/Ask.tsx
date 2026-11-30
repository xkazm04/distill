// Round 3, card r3-08: ask this page, on the device only. The question is a typed value (task askPage, class values):
// it routes only_on_device with no cloud fallback (route.ts; apps/web/src/ai.ts builds no cloud model for it), it is
// never kept anywhere but this component's state, and it never goes to the offscreen document (whose door refuses a
// values task) or to the agent. Without a ready model on this device the box says why and sends nothing.
// The answer passes ONE door (parseAnswer): it must rest on a sentence found in the main text, or it is refused as
// "This page does not say", so it cannot invent anything. Show me scrolls to that sentence and highlights it.
// The answer streams (spark WP2): while the model writes, the answer field so far is shown as plain text, marked as
// still being written; it is never trusted, and the door's verdict (answer or refusal) replaces it when the run ends.
import { useEffect, useId, useRef, useState } from "react";
import { cleanQuestion, parseAnswer, partialJsonString, prompts, QUESTION_MAX, schemas, type InferenceSource, type LocalModelState, type PageAnswer } from "@distill/engine";
import { localModelState, run } from "@distill/web/ai";
import type { CleanReport } from "../../messages";
import { deviceModelBlocked } from "../../offscreen/client";
import { firstPart } from "./mainText";
import { Failed, Note, Section, sentence, Waiting } from "./kit";
import { canRunTask, e2eFake, retryHelps, runTask } from "./runTask";
import { send } from "./send";
import { readerLang, shortReason } from "./Translate";

/** Why Ask cannot run here, in plain words; null when it can. */
export type AskBlocker = "no-ai" | "blocked" | "not-downloaded" | "no-model";

/** U-52 (EF-10, EF-16): said once, in More's footer, never as a section of its own. Short: the model line beside it
 *  says the model's state. */
export const BLOCKER_WORDS: Record<AskBlocker, string> = {
  "no-ai": "Ask is off: no AI is set up in this copy of Distill. Your question is never sent anywhere.",
  blocked: "Ask is off on this site: it keeps the AI out of the strip. Your question is never sent to the cloud.",
  "not-downloaded": "Ask waits for the AI model on this device. Your question is never sent to the cloud.",
  "no-model": "Ask is off: this computer cannot run the AI model. Your question is never sent to the cloud.",
};

/** Whether the question can be answered on this device here: a ready local model, in a frame the page lets run it. */
export function askBlocker(s: { ai: boolean; blocked: boolean; model: LocalModelState }): AskBlocker | null {
  if (!s.ai) return "no-ai";
  if (s.blocked) return "blocked";
  if (s.model === "downloadable" || s.model === "downloading") return "not-downloaded";
  if (s.model !== "available") return "no-model";
  return null;
}

async function readBlocker(): Promise<AskBlocker | null> {
  // E2E only: the stand-in model stands for a ready model on this device.
  if (import.meta.env.MODE === "e2e" && (await e2eFake())) return deviceModelBlocked() ? "blocked" : null;
  return askBlocker({ ai: await canRunTask(), blocked: deviceModelBlocked(), model: await localModelState() });
}

/** Why Ask cannot run here (null: it can; "checking" until known). Read once for the strip (main.tsx): the section and
 *  the footer's one line share it. `model` re-reads it when the model's state changes (a download finished). */
export function useAskBlocker(model: unknown): AskBlocker | null | "checking" {
  const [blocker, setBlocker] = useState<AskBlocker | null | "checking">("checking");
  useEffect(() => {
    let live = true;
    void readBlocker().then((b) => { if (live) setBlocker(b); }, () => { if (live) setBlocker("no-model"); });
    return () => { live = false; };
  }, [model]);
  return blocker;
}

const NOT_SAID = "This page does not say.";
const WHERE: Record<InferenceSource, string> = {
  on_device: "On this device",
  in_cloud: "In the cloud",
  agent: "By your own agent",
};

type AskState =
  | { phase: "idle" }
  /** `preview`: the answer field of the reply so far, while the model is still writing it (untrusted, text only). */
  | { phase: "asking"; preview?: string }
  | { phase: "answer"; answer: PageAnswer; source: InferenceSource }
  | { phase: "refused"; why: "not-on-page" | "no-answer" | "invalid" | "no-text"; source?: InferenceSource }
  | { phase: "failed"; problem: string; retry: boolean };

/**
 * U-54 (EO-24, EF-11): Ask is the first thing in This page, its button the primary one while the box holds a question.
 * The answer sits in a card with where it ran and Show me, and is brought into view (on a phone the sheet goes full:
 * `onAnswer`). U-52: with no AI that can answer here the section is not shown at all; More's footer says why, once.
 */
export function AskSection(props: { report: CleanReport; setReport: (r: CleanReport) => void; blocker: AskBlocker | null | "checking"; onAnswer?: () => void }) {
  const [blockedNow, setBlockedNow] = useState(false);
  const blocker = blockedNow ? "blocked" : props.blocker;
  const [question, setQuestion] = useState("");
  const [state, setState] = useState<AskState>({ phase: "idle" });
  const [gone, setGone] = useState(false);
  const inputId = useId();
  const out = useRef<HTMLDivElement>(null);
  const { onAnswer } = props;

  // The answer (or the refusal, or the failure) arrives: into view, inside More's body; on a phone the sheet goes full.
  const settledPhase = state.phase === "answer" || state.phase === "refused" || state.phase === "failed";
  useEffect(() => {
    if (!settledPhase) return;
    onAnswer?.();
    const t = setTimeout(() => out.current?.scrollIntoView?.({ block: "nearest" }), 60);
    return () => clearTimeout(t);
  }, [settledPhase, state, onAnswer]);

  const ask = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = cleanQuestion(question);
    if (!q || blocker !== null || state.phase === "asking") return;
    // Checked again right before the run: the question goes nowhere but a model on this device.
    if (deviceModelBlocked()) { setBlockedNow(true); return; }
    setGone(false);
    setState({ phase: "asking" });
    try {
      const blocks = firstPart(await send<"distill:caption:mainText">({ type: "distill:caption:mainText" }));
      if (!blocks.length) { setState({ phase: "refused", why: "no-text" }); return; }
      const prompt = prompts.askPage(q, blocks, readerLang());
      const onText = (soFar: string) => {
        const preview = partialJsonString(soFar, "answer");
        if (preview) setState((s) => (s.phase === "asking" ? { phase: "asking", preview } : s));
      };
      // The frame's own run streams; the e2e build's stand-in model answers whole (runTask).
      const r = import.meta.env.MODE === "e2e" && (await e2eFake())
        ? await runTask("askPage", prompt, schemas.ask, { blocks, question: q })
        : await run("askPage", prompt, schemas.ask, { blocks, question: q }, { onText });
      const a = parseAnswer(r.data, blocks);
      setState(a.kind === "answer"
        ? { phase: "answer", answer: a.answer, source: r.source }
        : { phase: "refused", why: a.why, source: r.source });
    } catch (err) {
      setState({ phase: "failed", problem: shortReason(err), retry: retryHelps(err) });
    }
  };

  const show = async (a: PageAnswer) => {
    const r = await send<"distill:caption:showText">({ type: "distill:caption:showText", blockId: a.blockId, sentence: a.sentence }).catch(() => ({ found: false }));
    setGone(!r.found);
  };

  if (blocker !== null) return null;
  const hasQuestion = !!cleanQuestion(question);

  return (
    <Section id="cap-ask-h" title="Ask this page" testid="cap-ask" className="ask" attrs={{ "data-phase": state.phase }}
      waiting={state.phase === "asking"}>
      <form className="ask-form" onSubmit={(e) => void ask(e)}>
        <label htmlFor={inputId} className="vh">Your question about this page</label>
        {/* U-53: the privacy note is the box's placeholder and title, not a line of its own. */}
        <input id={inputId} className="ask-input" type="text" value={question} maxLength={QUESTION_MAX} autoComplete="off"
          spellCheck={false} placeholder="Ask this page - answered on this device" title={ASK_NOTE}
          onChange={(e) => setQuestion(e.target.value)} data-testid="cap-ask-input" />
        <button type="submit" className={hasQuestion ? "btn primary" : "btn"} disabled={!hasQuestion || state.phase === "asking"} data-testid="cap-ask-go">Ask</button>
      </form>
      <div aria-live="polite" className="ask-out" ref={out}>
        {state.phase === "asking" && !state.preview && <Waiting label="Reading the page on this device..." shape="lines" rows={2} testid="cap-ask-waiting" />}
        {state.phase === "asking" && state.preview && (
          <div className="ask-answer" data-testid="cap-ask-preview">
            <p className="ask-text">{state.preview}</p>
            <Note>Writing on this device...</Note>
          </div>
        )}
        {state.phase === "answer" && (
          <div className="ask-answer ask-card" data-testid="cap-ask-answer" data-src={state.source}>
            <p className="ask-text" data-testid="cap-ask-text">{state.answer.answer}</p>
            <div className="ask-foot">
              <span className="chip sm" data-src={state.source} data-testid="cap-ask-where">{WHERE[state.source]}</span>
              <button type="button" className="btn quiet" onClick={() => void show(state.answer)} data-testid="cap-ask-show">Show me</button>
            </div>
            {gone && <Note>That part is no longer on the page.</Note>}
          </div>
        )}
        {state.phase === "refused" && (
          <div className="ask-answer ask-card" data-testid="cap-ask-refused" data-why={state.why}>
            <p className="ask-text">{NOT_SAID}</p>
            <Note>
              {state.why === "not-on-page" ? "The AI gave an answer that is not found on the page, so it is not shown. "
                : state.why === "invalid" ? "The AI's answer could not be used, so it is not shown. "
                : state.why === "no-text" ? "Distill found no main text on this page to answer from. " : ""}
              {state.source ? `${WHERE[state.source]}.` : ""}
            </Note>
          </div>
        )}
        {state.phase === "failed" && (
          <Failed why={sentence("No answer", state.problem)} testid="cap-ask-failed" retryTestid="cap-ask-retry"
            onRetry={state.retry && cleanQuestion(question) ? () => void ask() : undefined} retryLabel="Try again: ask the same question" />
        )}
      </div>
    </Section>
  );
}

/** What the box promises, in its title (U-53: no standing note under it). */
export const ASK_NOTE = "Answers come only from this page's text, on this device. Your question is never sent to the cloud.";
