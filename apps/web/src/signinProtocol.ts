// The extension's Google sign-in (Firebase's documented Chrome-extension pattern): side panel -> service worker ->
// offscreen document, which frames the hosted page signin.html; that page runs signInWithPopup on its own auth instance
// and posts back ONLY the Google tokens. The side panel links them to its anonymous user (firebase.ts, linkGoogle).
// This file holds the names both sides share and nothing else, so the sign-in page's bundle stays small (no AI SDK).

/** Side panel -> service worker (chrome.runtime.sendMessage): get a Google credential through the offscreen document. */
export const GOOGLE_SIGNIN_REQUEST = "distill:signin:google";
/** Service worker -> offscreen document: frame the sign-in page and wait for its answer. */
export const OFFSCREEN_SIGNIN = "distill:offscreen:signin";

/** What comes back to the side panel. `code` is a Firebase Auth error code (`auth/...`) or a Distill one
 *  (`distill/timeout`, `distill/no-page`), never shown to the person as is. */
export type GoogleSigninReply = { ok: true; idToken: string; accessToken?: string } | { ok: false; code: string };

/** Sign-in page -> offscreen document, once its script runs: the page is there (a page the browser refused to frame
 *  never says this, so the offscreen document stops waiting early instead of at the long timeout). */
export interface SigninReady { type: "distill:signin:ready" }
export const isSigninReady = (m: unknown): m is SigninReady => (m as Partial<SigninReady> | null)?.type === "distill:signin:ready";

/** Offscreen document -> sign-in page (postMessage to the page's origin), after the page said it is ready. */
export interface SigninStart { type: "distill:signin:start" }
/** Sign-in page -> offscreen document (postMessage to the extension's origin only). */
export type SigninResult = { type: "distill:signin:result" } & GoogleSigninReply;

export const isSigninStart = (m: unknown): m is SigninStart => (m as Partial<SigninStart> | null)?.type === "distill:signin:start";

export function isSigninResult(m: unknown): m is SigninResult {
  const x = m as Partial<SigninResult> & { idToken?: unknown; code?: unknown } | null;
  if (!x || x.type !== "distill:signin:result") return false;
  return x.ok === true ? typeof x.idToken === "string" && x.idToken.length > 0 : x.ok === false && typeof x.code === "string";
}

/** Where the hosted sign-in page lives: the Firebase Hosting site of the configured project. */
export function signinPageUrl(projectId: string | undefined): string | null {
  return projectId && /^[a-z0-9-]+$/.test(projectId) ? `https://${projectId}.web.app/signin.html` : null;
}

/** The only parent the sign-in page answers: Distill's extension (its id comes from the manifest key, built in). */
export const extensionOrigin = (id: string): string => `chrome-extension://${id}`;
