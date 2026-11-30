// U-57 (owner D4), the frame side: the page is not decorated by default. The page draws a claim's line only while More
// shows the claims, and a thing to do's line only while More shows the things to do (both while a tour runs, which the
// page knows by itself). More tells the page which list it shows with useMarksFor(part); closing More (unmounting it)
// takes the lines off. "Keep marks on the page" (a Settings switch, off by default) brings back the lines that stay
// while you read: kept on this device under KEEP_MARKS_KEY, which the page follows as it changes.
import { useEffect } from "react";
import { KEEP_MARKS_KEY } from "../marks";
import { send } from "./send";

export { KEEP_MARKS_KEY };

/** The lists whose marks a part of More shows: the claims in Check, the things to do in Do (or To do). */
export function marksForPart(part: string | null): { claims: boolean; actions: boolean } {
  return { claims: part === "check", actions: part === "do" || part === "todo" };
}

const tell = (m: { claims: boolean; actions: boolean }) =>
  send<"distill:caption:marksFor">({ type: "distill:caption:marksFor", ...m }).catch(() => undefined);

/** Call in More with the part shown now (null while none): the page draws that part's marks, and none once More goes. */
export function useMarksFor(part: string | null): void {
  const { claims, actions } = marksForPart(part);
  useEffect(() => {
    void tell({ claims, actions });
  }, [claims, actions]);
  useEffect(() => () => { void tell({ claims: false, actions: false }); }, []);
}

/** "Keep marks on the page": false unless the person switched it on. */
export async function readKeepMarks(): Promise<boolean> {
  try { return (await chrome.storage.local.get(KEEP_MARKS_KEY))[KEEP_MARKS_KEY] === true; } catch { return false; }
}

/** Keeps the switch on this device; the page follows it at once. */
export async function saveKeepMarks(on: boolean): Promise<void> {
  try { await chrome.storage.local.set({ [KEEP_MARKS_KEY]: on }); } catch { /* kept for this page only */ }
}
