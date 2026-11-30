// Round 5, r5-02: What was removed, on the kit: the list of removed items, each with Show. U-51 (owner D2): it heads the
// Changes part, and Distill's own controls (Open side panel, Close Distill, the model line) moved out of it into More's
// footer (MoreFoot), the same on every tab. U-52: with nothing removed the section is not shown.
import type { LocalModelState } from "@distill/engine";
import type { CleanReport } from "../../messages";
import { BLOCKER_WORDS, type AskBlocker } from "./Ask";
import { Note, Rows, Section } from "./kit";

const MODEL_WORDS: Record<LocalModelState, string> = {
  available: "AI model on this device: ready.",
  downloadable: "AI model on this device: not downloaded yet.",
  downloading: "AI model on this device: downloading.",
  unavailable: "This computer cannot run the AI model on the device.",
};

export function RemovedSection(props: { report: CleanReport; restore: (id: string) => void }) {
  const { report } = props;
  const removed = report.items.length - report.restored.length;
  if (report.items.length === 0 && !report.unlockedScroll) return null;
  return (
    <Section id="cap-removed-h" title="What was removed" count={removed} testid="cap-removed" className="removed-part">
      {report.items.length > 0 && (
        <Rows className="removed" label="Removed from the page">
          {report.items.map((it) => {
            const back = report.restored.includes(it.id);
            // The kit's plain row, kept flat (the label is the row's first span, as the e2e specs and probes read it).
            return (
              <li key={it.id} className={`k-row k-row-plain${back ? " back" : ""}`} data-testid="cap-removed-item">
                <span className="k-text">{it.label}</span>
                {back ? <span className="note removed-back">Back on the page</span> : (
                  <span className="k-acts">
                    <button type="button" className="btn quiet" onClick={() => props.restore(it.id)} aria-label={`Show ${it.label} again`}>Show</button>
                  </span>
                )}
              </li>
            );
          })}
        </Rows>
      )}
      {removed > 1 && <button type="button" className="btn quiet" onClick={() => props.restore("all")}>Show everything again</button>}
      {report.unlockedScroll && <Note>The page could not scroll while its pop-up was up. Distill let it scroll again.</Note>}
    </Section>
  );
}

/**
 * U-51 (EO-9, EF-8): More's slim footer, the same on every tab: the model on this device (with Download while it can be
 * downloaded), what that leaves off (U-52: said once, here), then Open side panel and Close Distill.
 */
export function MoreFoot(props: {
  model: LocalModelState | "checking"; modelBlocked: boolean; download: () => void; openPanel: () => void; close: () => void;
  onDeviceOnly: string | null; askBlocker: AskBlocker | null | "checking";
}) {
  const { model, askBlocker } = props;
  return (
    <>
      <p className="model" data-testid="cap-model" data-state={model}>
        {model === "checking" ? "Checking the AI model on this device..." : MODEL_WORDS[model]}
        {model === "downloadable" && !props.modelBlocked && <> <button type="button" className="btn quiet" onClick={props.download}>Download</button></>}
      </p>
      <button type="button" className="btn quiet" onClick={props.openPanel} data-testid="cap-open-panel">Open side panel</button>
      <button type="button" className="btn quiet" onClick={props.close} data-testid="cap-close">Close Distill</button>
      {askBlocker && askBlocker !== "checking" && (
        <p className="foot-ai" data-testid="cap-ask-unavailable" data-why={askBlocker}>{BLOCKER_WORDS[askBlocker]}</p>
      )}
      {props.onDeviceOnly && <p className="foot-ai">{props.onDeviceOnly}</p>}
    </>
  );
}
