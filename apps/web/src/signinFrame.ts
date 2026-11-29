// The hosted sign-in page's one door (signin.html, see signinProtocol.ts): it answers a start message only from the
// Distill extension's offscreen document that frames it, and sends back only the Google tokens, to that origin only.
import { isSigninStart, type GoogleSigninReply, type SigninResult } from "./signinProtocol";

export interface SigninFrameDeps {
  /** chrome-extension://<id>: the only origin this page answers and posts to. */
  extensionOrigin: string;
  /** The window that framed this page (window.parent); null when the page is not framed. */
  parent: Pick<Window, "postMessage"> | null;
  /** Runs the Google popup on this page's own auth instance and returns the tokens of its credential. */
  signIn: () => Promise<{ idToken: string; accessToken?: string }>;
  /** Plain words for the page itself, for a person who sees it. */
  say?: (words: string) => void;
}

/** The page's message listener. Ignores anything not from the extension's offscreen parent; one sign-in at a time. */
export function signinListener(deps: SigninFrameDeps): (e: MessageEvent) => void {
  let busy = false;
  return (e) => {
    if (!deps.parent || e.origin !== deps.extensionOrigin || e.source !== deps.parent || !isSigninStart(e.data) || busy) return;
    busy = true;
    deps.say?.("Choose your Google account in the window that opened.");
    const post = (reply: GoogleSigninReply) => {
      const m: SigninResult = { type: "distill:signin:result", ...reply };
      deps.parent?.postMessage(m, deps.extensionOrigin);
    };
    deps.signIn().then(
      (t) => {
        post({ ok: true, idToken: t.idToken, ...(t.accessToken ? { accessToken: t.accessToken } : {}) });
        deps.say?.("Done. You can go back to Distill.");
      },
      (err: unknown) => {
        const code = typeof (err as { code?: unknown })?.code === "string" ? (err as { code: string }).code : "distill/unknown";
        post({ ok: false, code });
        deps.say?.("Linking did not finish. You can go back to Distill.");
      },
    ).finally(() => { busy = false; });
  };
}
