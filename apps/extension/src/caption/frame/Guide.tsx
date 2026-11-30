// U-50 (owner D1, 2026-11-30; EF-4): on a form in a language that is not the reader's, the strip's one contextual action is
// "Guide me in English": it opens the side panel on Fill a form, the step-by-step wizard. It reverses the 2026-11-21 note
// that the strip suggests no next step: this is an offered button, and nothing starts by itself. The request carries no
// page content and no value: only "wayfill" and this tab, in chrome.storage.session, which the panel reads when it
// opens (and follows while it is open). The person's answers stay where the panel keeps them, on this device.
import { PANEL_VIEW_KEY, type PanelViewRequest } from "../../messages";
import { tabId } from "./send";
import { langName } from "./status";

/** Asks the side panel to show Fill a form, then opens it. Both inside the click: Chrome opens a side panel only in
 *  answer to a gesture, so nothing is awaited before `open`. */
export function openGuide(onError: (e: unknown) => void): void {
  const ask: PanelViewRequest = { view: "wayfill", tabId, at: Date.now() };
  void chrome.storage.session.set({ [PANEL_VIEW_KEY]: ask }).catch(onError);
  chrome.sidePanel.open({ tabId }).catch(onError);
}

export function GuideButton(props: { reader: string; onError: (e: unknown) => void }) {
  return (
    <button type="button" className="btn primary guide-btn" data-testid="cap-guide" onClick={() => openGuide(props.onError)}
      title="Opens the Distill side panel on Fill a form: the form, one step at a time, in your language. Your answers stay on this device.">
      Guide me in {langName(props.reader)}
    </button>
  );
}
