// The hosted sign-in page (signin.html, served at https://<project>.web.app/signin.html). The Distill extension frames it
// in its offscreen document, because an extension page may not load the remote script Google's popup needs. Here, on
// the web, it may: this page runs signInWithPopup on its own auth instance (in memory only, nothing kept) and posts back
// only { idToken, accessToken } to the extension's origin. The side panel links them to its anonymous user.
import { initializeApp } from "firebase/app";
import {
  browserPopupRedirectResolver, GoogleAuthProvider, inMemoryPersistence, initializeAuth, signInWithPopup, signOut, type Auth,
} from "firebase/auth";
import { extensionOrigin, type SigninReady } from "./signinProtocol";
import { signinListener } from "./signinFrame";

let authReady: Promise<Auth> | null = null;

/** This page's own app and auth, made once: in memory only, with the popup resolver (allowed here, on the web). */
async function makeAuth(): Promise<Auth> {
  const app = initializeApp({
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string,
    appId: import.meta.env.VITE_FIREBASE_APP_ID as string,
  });
  // App Check with reCAPTCHA Enterprise when the hosted build has a site key (Auth may enforce App Check).
  const siteKey = import.meta.env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY as string | undefined;
  if (siteKey) {
    const { initializeAppCheck, ReCaptchaEnterpriseProvider } = await import("firebase/app-check");
    initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(siteKey), isTokenAutoRefreshEnabled: false });
  }
  return initializeAuth(app, { persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver });
}

async function googleTokens(): Promise<{ idToken: string; accessToken?: string }> {
  authReady ??= makeAuth();
  const auth = await authReady;
  const result = await signInWithPopup(auth, new GoogleAuthProvider());
  const credential = GoogleAuthProvider.credentialFromResult(result);
  await signOut(auth).catch(() => undefined);
  if (!credential?.idToken) throw Object.assign(new Error("no Google token"), { code: "distill/no-token" });
  return { idToken: credential.idToken, ...(credential.accessToken ? { accessToken: credential.accessToken } : {}) };
}

const status = document.getElementById("signin-status");
const id = import.meta.env.VITE_DISTILL_EXTENSION_ID as string | undefined;
const framed = window.parent !== window;
if (id && framed) {
  // Ready before the start message arrives, so the popup opens at once when it does.
  authReady = makeAuth();
  addEventListener("message", signinListener({
    extensionOrigin: extensionOrigin(id),
    parent: window.parent,
    signIn: googleTokens,
    say: (words) => { if (status) status.textContent = words; },
  }));
  const ready: SigninReady = { type: "distill:signin:ready" };
  window.parent.postMessage(ready, extensionOrigin(id)); // delivered only when the parent is Distill's extension
}
