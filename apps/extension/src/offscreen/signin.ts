// The offscreen document's part of the Google link (Firebase's Chrome-extension pattern; @distill/web signinProtocol.ts):
// it frames the hosted sign-in page, waits for the page to say it is ready, asks it to sign in, and hands back only the
// Google tokens. A message from any other origin or window is ignored, so no other page can answer for it.
import { isSigninReady, isSigninResult, type GoogleSigninReply, type SigninStart } from "../messages";

/** How long the page has to say it is there (a page the browser refuses to frame never does). */
export const READY_MS = 15_000;
/** How long the person has to choose an account in Google's window. */
export const SIGNIN_MS = 180_000;

export interface FrameSigninOptions {
  url: string;
  doc?: Document;
  win?: Window;
  readyMs?: number;
  signinMs?: number;
}

/** Frames `url`, runs one sign-in through it and removes the frame again. Never rejects: a failure is a reply. */
export function frameSignin({ url, doc = document, win = window, readyMs = READY_MS, signinMs = SIGNIN_MS }: FrameSigninOptions): Promise<GoogleSigninReply> {
  const origin = new URL(url).origin;
  return new Promise<GoogleSigninReply>((resolve) => {
    const frame = doc.createElement("iframe");
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (reply: GoogleSigninReply) => {
      if (timer !== undefined) clearTimeout(timer);
      win.removeEventListener("message", onMessage);
      frame.remove();
      resolve(reply);
    };
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== origin || !frame.contentWindow || e.source !== frame.contentWindow) return;
      if (isSigninReady(e.data)) {
        if (timer !== undefined) clearTimeout(timer);
        timer = setTimeout(() => finish({ ok: false, code: "distill/timeout" }), signinMs);
        const start: SigninStart = { type: "distill:signin:start" };
        frame.contentWindow.postMessage(start, origin);
        return;
      }
      if (!isSigninResult(e.data)) return;
      finish(e.data.ok
        ? { ok: true, idToken: e.data.idToken, ...(e.data.accessToken ? { accessToken: e.data.accessToken } : {}) }
        : { ok: false, code: e.data.code });
    };
    win.addEventListener("message", onMessage);
    timer = setTimeout(() => finish({ ok: false, code: "distill/no-page" }), readyMs);
    frame.src = url;
    doc.body.append(frame);
  });
}
