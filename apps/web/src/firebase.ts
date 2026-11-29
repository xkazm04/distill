// Firebase wiring for the web app and the extension side panel. Config comes from VITE_FIREBASE_* (see .env.example).
// Nothing here runs at import time: `getFirebase()` returns null when the app is not configured, so every screen can
// show a plain "not configured" state instead of crashing.
//
// Two builds share this file. The web app and the build-it-yourself extension ("own") use App Check, anonymous Auth,
// Firestore and Remote Config. The public extension build (VITE_EXT_VARIANT=public) uses none of them: AI runs only on
// the device, so it needs only the app and the AI service. The other modules are imported dynamically inside a branch
// the bundler drops when the variant is "public", so their code (and the reCAPTCHA loader) is not in that bundle at all.
import { initializeApp, type FirebaseApp } from "firebase/app";
import type { Auth } from "firebase/auth";
import type { Firestore } from "firebase/firestore";
import type { RemoteConfig } from "firebase/remote-config";
import { getAI, type AI } from "firebase/ai";
import { REMOTE_CONFIG_DEFAULTS, type RemoteConfigKey } from "@distill/engine";
import { GOOGLE_SIGNIN_REQUEST, signinPageUrl, type GoogleSigninReply } from "./signinProtocol";

interface CommonServices {
  app: FirebaseApp;
  ai: AI;
  /** Null in the public build, which has no account. */
  auth: Auth | null;
  /** Null in the public build, which fetches no Remote Config (the built-in defaults are in force). */
  remoteConfig: RemoteConfig | null;
  /** Remote Config values as activated at start-up (empty when none were fetched). */
  config: Partial<Record<RemoteConfigKey, string>>;
  /** How App Check was set up, for the status line. */
  appCheck: "recaptcha" | "debug" | "off";
}

/** Firestore is usable only when there is a signed-in (anonymous) user. The public build has neither. */
export type FirebaseServices = CommonServices & ({ uid: string; db: Firestore } | { uid: null; db: Firestore | null });

// Each value is read as `import.meta.env.NAME`, never through a saved `import.meta.env` object: a build inlines a saved
// object whole, with every VITE_* name and value in it, and the public build must not carry the App Check names.

export function firebaseConfig() {
  return {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
    appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  };
}

export function isFirebaseConfigured(): boolean {
  const c = firebaseConfig();
  return Boolean(c.apiKey && c.projectId && c.appId);
}

const inExtension = () => typeof location !== "undefined" && location.protocol === "chrome-extension:";

let pending: Promise<FirebaseServices | null> | null = null;

export function getFirebase(): Promise<FirebaseServices | null> {
  if (!isFirebaseConfigured()) return Promise.resolve(null);
  pending ??= init().catch((e) => {
    pending = null;
    throw e;
  });
  return pending;
}

async function init(): Promise<FirebaseServices> {
  const app = initializeApp(firebaseConfig() as Record<string, string>);

  // The public extension build: the AI service only. No App Check (no token is ever needed for ONLY_ON_DEVICE: the
  // SDK fetches one only for a cloud request), no Auth, no Firestore, no Remote Config fetch. The literal comparison
  // is replaced at build time, so everything after this block is dead code in that build and is dropped.
  if (import.meta.env.VITE_EXT_VARIANT === "public") {
    return { app, ai: getAI(app), auth: null, remoteConfig: null, config: {}, appCheck: "off", uid: null, db: null };
  }

  const [appCheckSdk, authSdk, firestoreSdk, remoteConfigSdk] = await Promise.all([
    import("firebase/app-check"),
    import("firebase/auth"),
    import("firebase/firestore"),
    import("firebase/remote-config"),
  ]);

  // App Check first, so every later SDK call carries a token. The extension (and local dev) cannot load the reCAPTCHA
  // script, so they use a debug token registered in the console; the hosted web app uses reCAPTCHA Enterprise.
  let appCheck: FirebaseServices["appCheck"] = "off";
  const debugToken = import.meta.env.VITE_APPCHECK_DEBUG_TOKEN as string | undefined;
  const siteKey = import.meta.env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY as string | undefined;
  if ((inExtension() || import.meta.env.DEV) && debugToken) {
    (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN?: string }).FIREBASE_APPCHECK_DEBUG_TOKEN = debugToken;
    appCheck = "debug";
  }
  if (siteKey || appCheck === "debug") {
    appCheckSdk.initializeAppCheck(app, {
      provider: new appCheckSdk.ReCaptchaEnterpriseProvider(siteKey ?? "debug-no-site-key"),
      isTokenAutoRefreshEnabled: true,
    });
    if (appCheck !== "debug") appCheck = "recaptcha";
  }

  // initializeAuth with IndexedDB persistence only: no popup/redirect resolver, so no remote script is loaded
  // (a Manifest V3 extension page may not load remote code).
  const auth = authSdk.initializeAuth(app, { persistence: authSdk.indexedDBLocalPersistence });
  let uid: string | null = null;
  try {
    uid = (auth.currentUser ?? (await authSdk.signInAnonymously(auth)).user).uid;
  } catch {
    uid = null; // anonymous sign-in not enabled yet: Firestore features stay off, the rest still works
  }

  const remoteConfig = remoteConfigSdk.getRemoteConfig(app);
  remoteConfig.defaultConfig = { ...REMOTE_CONFIG_DEFAULTS };
  remoteConfig.settings.minimumFetchIntervalMillis = import.meta.env.DEV ? 0 : 60 * 60 * 1000;
  try {
    await remoteConfigSdk.fetchAndActivate(remoteConfig);
  } catch {
    /* defaults stay in force */
  }
  const config: CommonServices["config"] = {};
  for (const key of Object.keys(REMOTE_CONFIG_DEFAULTS) as RemoteConfigKey[]) {
    config[key] = remoteConfigSdk.getValue(remoteConfig, key).asString();
  }

  const db = firestoreSdk.getFirestore(app);
  // replay protection: limited-use App Check tokens per request, per Firebase AI Logic guidance
  const ai = appCheck !== "off" ? getAI(app, { useLimitedUseAppCheckTokens: true }) : getAI(app);
  const common = { app, ai, auth, remoteConfig, config, appCheck };
  return uid ? { ...common, uid, db } : { ...common, uid: null, db };
}

/** A Remote Config value, or its built-in default when Firebase is absent, the fetch failed or the build has none. */
export function remoteValue(services: FirebaseServices | null, key: RemoteConfigKey): string {
  return services?.config[key] || REMOTE_CONFIG_DEFAULTS[key];
}

// ---- Spark hackathon-eligibility (contract; WP4 implements) ------------------------------------------------------

/** Who is signed in, for the account line in Settings. `google` carries the linked account's email for display only. */
export type AccountState =
  | { kind: "none" } // Firebase absent, the public build, or anonymous sign-in failed
  | { kind: "anonymous" }
  | { kind: "google"; email: string };

/** How a "Link your Google account" press ended. Any failure leaves the anonymous user (and its data) as it was. */
export type LinkResult =
  | { ok: true; account: AccountState }
  | { ok: false; reason: "cancelled" | "unavailable" | "other"; words: string };

// The extension's sign-in protocol (side panel, service worker, offscreen document, hosted page), shared from here.
export * from "./signinProtocol";

/** The hosted sign-in page the extension frames: signin.html on this project's Firebase Hosting site. */
export function googleSigninPageUrl(): string | null {
  return signinPageUrl(firebaseConfig().projectId);
}

type AuthSdk = typeof import("firebase/auth");
type FbUser = import("firebase/auth").User;

/** The words for each way a link can end without linking. Every one says the account is as it was. */
export const LINK_WORDS = {
  unavailable: "Linking a Google account is not available in this copy of Distill.",
  notEnabled: "Linking a Google account is not switched on for Distill yet. Nothing changed.",
  noUser: "Distill has no account on this device yet, so there is nothing to link. Nothing changed.",
  cancelled: "Linking was cancelled. Nothing changed.",
  blocked: "The browser blocked the Google window. Allow pop-ups for Distill and try again. Nothing changed.",
  other: "Linking your Google account did not work. Nothing changed; you can try again.",
  switched: "This Google account already had Distill, so Distill switched to it. What you saved before stays on this device.",
} as const;

/** Results of a link that signed in to an existing account instead (auth/credential-already-in-use). */
const switchedResults = new WeakSet<object>();
/** True when the link found the Google account already in use and Distill switched to it: say LINK_WORDS.switched.
 *  (The contract's LinkResult has no words on success; see the WP4 report for the proposed `switched` field.) */
export function linkSwitchedAccount(r: LinkResult): boolean {
  return switchedResults.has(r);
}

function accountOf(user: FbUser | null | undefined): AccountState {
  if (!user) return { kind: "none" };
  if (user.isAnonymous) return { kind: "anonymous" };
  const email = user.email ?? user.providerData.find((p) => p.providerId === "google.com")?.email ?? "";
  return { kind: "google", email: email || "your Google account" };
}

const codeOf = (e: unknown): string => (typeof (e as { code?: unknown })?.code === "string" ? (e as { code: string }).code : "");

/** A failed link in plain words, by its Firebase (or Distill) error code. */
function failure(code: string): LinkResult {
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request" || code === "auth/user-cancelled") {
    return { ok: false, reason: "cancelled", words: LINK_WORDS.cancelled };
  }
  if (code === "auth/operation-not-allowed" || code === "auth/admin-restricted-operation") {
    return { ok: false, reason: "unavailable", words: LINK_WORDS.notEnabled };
  }
  if (code === "auth/popup-blocked") return { ok: false, reason: "other", words: LINK_WORDS.blocked };
  return { ok: false, reason: "other", words: LINK_WORDS.other };
}

/** The account as it is now. */
export async function accountState(): Promise<AccountState> {
  if (import.meta.env.VITE_EXT_VARIANT === "public") return { kind: "none" };
  try {
    const services = await getFirebase();
    return accountOf(services?.auth?.currentUser);
  } catch {
    return { kind: "none" };
  }
}

/** The Google credential for the extension: the service worker frames the hosted sign-in page in the offscreen
 *  document (Firebase's Chrome-extension pattern) and hands back only the Google tokens. */
async function extensionGoogleTokens(): Promise<{ idToken: string; accessToken?: string }> {
  const rt = (globalThis as { chrome?: { runtime?: { sendMessage?: (m: unknown) => Promise<unknown> } } }).chrome?.runtime;
  if (!rt?.sendMessage) throw Object.assign(new Error("no extension runtime"), { code: "distill/no-runtime" });
  const reply = (await rt.sendMessage({ type: GOOGLE_SIGNIN_REQUEST })) as GoogleSigninReply | undefined;
  if (!reply) throw Object.assign(new Error("no answer"), { code: "distill/no-answer" });
  if (!reply.ok) throw Object.assign(new Error("sign-in failed"), { code: reply.code });
  return reply;
}

/** The person's Google account already has a Distill user: sign in to it with the credential the error carries. The
 *  anonymous user is left as it was (its device data stays on the device). */
async function switchTo(authSdk: AuthSdk, services: FirebaseServices, e: unknown): Promise<LinkResult> {
  const credential = authSdk.GoogleAuthProvider.credentialFromError(e as import("firebase/app").FirebaseError);
  if (!credential || !services.auth) return failure("");
  const { user } = await authSdk.signInWithCredential(services.auth, credential);
  // data.ts reads the uid from the services object on every call: point it at the account now signed in.
  (services as { uid: string | null }).uid = user.uid;
  const r: LinkResult = { ok: true, account: accountOf(user) };
  switchedResults.add(r);
  return r;
}

/** Links the anonymous user to a Google account (web: popup; extension: offscreen document + hosted sign-in page).
 *  When that Google account already has a Distill user, signs in to it instead. Needs a user gesture.
 *
 *  OWNER ACTION: the Google provider must be enabled in the Firebase console (Authentication -> Sign-in method ->
 *  Google). Until then Firebase answers auth/operation-not-allowed and this returns reason "unavailable". */
export async function linkGoogle(): Promise<LinkResult> {
  if (import.meta.env.VITE_EXT_VARIANT === "public") return { ok: false, reason: "unavailable", words: LINK_WORDS.unavailable };
  let services: FirebaseServices | null;
  try {
    services = await getFirebase();
  } catch {
    services = null;
  }
  if (!services?.auth) return { ok: false, reason: "unavailable", words: LINK_WORDS.unavailable };
  const user = services.auth.currentUser;
  if (!user) return { ok: false, reason: "unavailable", words: LINK_WORDS.noUser };
  if (!user.isAnonymous) return { ok: true, account: accountOf(user) };

  const authSdk = await import("firebase/auth");
  try {
    // Any extension build (VITE_EXT_VARIANT is set there, so the popup branch below is dropped from its bundle) or an
    // extension page: an extension page may not load remote code, so no popup resolver here, ever (apis.google.com).
    // The hosted page ran the popup; this side only links the tokens it sent.
    if (import.meta.env.VITE_EXT_VARIANT || inExtension()) {
      const tokens = await extensionGoogleTokens();
      const credential = authSdk.GoogleAuthProvider.credential(tokens.idToken, tokens.accessToken);
      const linked = await authSdk.linkWithCredential(user, credential);
      return { ok: true, account: accountOf(linked.user) };
    }
    // The web app: the popup resolver only here, at link time (initializeAuth has none, for the extension's sake).
    const linked = await authSdk.linkWithPopup(user, new authSdk.GoogleAuthProvider(), authSdk.browserPopupRedirectResolver);
    return { ok: true, account: accountOf(linked.user) };
  } catch (e) {
    if (codeOf(e) === "auth/credential-already-in-use") {
      try {
        return await switchTo(authSdk, services, e);
      } catch (e2) {
        return failure(codeOf(e2));
      }
    }
    return failure(codeOf(e));
  }
}

/** How App Check was set up ("recaptcha" | "debug" | "off"), for the model card's legend; "off" when Firebase is absent. */
export async function appCheckMode(): Promise<CommonServices["appCheck"]> {
  try {
    return (await getFirebase())?.appCheck ?? "off";
  } catch {
    return "off";
  }
}

/** Realtime Remote Config: calls `onChange` with the keys that changed after they are activated (onConfigUpdate).
 *  Returns an unsubscribe. No-op in the public build and when Firebase is absent. */
export function onRemoteConfigChange(onChange: (keys: RemoteConfigKey[]) => void): () => void {
  if (import.meta.env.VITE_EXT_VARIANT === "public" || !isFirebaseConfigured()) return () => {};
  let stopped = false;
  let unsubscribe: (() => void) | null = null;
  void (async () => {
    const services = await getFirebase();
    const remoteConfig = services?.remoteConfig;
    if (!services || !remoteConfig || stopped) return;
    const rc = await import("firebase/remote-config");
    if (stopped) return;
    const known = Object.keys(REMOTE_CONFIG_DEFAULTS) as RemoteConfigKey[];
    unsubscribe = rc.onConfigUpdate(remoteConfig, {
      next: async (update) => {
        try {
          await rc.activate(remoteConfig);
        } catch {
          return; // not activated: the values in force stay as they are
        }
        // ai.ts reads services.config through remoteValue on every run, so updating it in place makes the change live.
        for (const key of known) services.config[key] = rc.getValue(remoteConfig, key).asString();
        const changed = [...update.getUpdatedKeys()].filter((k): k is RemoteConfigKey => (known as string[]).includes(k));
        if (!stopped && changed.length) onChange(changed);
      },
      error: () => { /* the realtime stream stopped (offline, CSP, quota): the values in force stay */ },
      complete: () => {},
    });
  })().catch(() => undefined);
  return () => {
    stopped = true;
    unsubscribe?.();
  };
}
