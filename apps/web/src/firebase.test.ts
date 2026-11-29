// WP4: the account link (web popup, extension offscreen tokens), App Check mode, limited-use App Check tokens for AI
// Logic, and realtime Remote Config. Every Firebase SDK is mocked; the config is stubbed so firebase.ts starts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => {
  const state = {
    resolverReads: 0,
    currentUser: null as null | Record<string, unknown>,
    rcValues: {} as Record<string, string>,
    observer: null as null | { next: (u: { getUpdatedKeys(): Set<string> }) => Promise<void> | void },
  };
  class GoogleAuthProvider {
    static credential = vi.fn((idToken: string, accessToken?: string) => ({ providerId: "google.com", idToken, accessToken }));
    static credentialFromError = vi.fn((_e: unknown) => ({ providerId: "google.com", idToken: "from-error" }));
  }
  return {
    state,
    GoogleAuthProvider,
    getAI: vi.fn((..._a: unknown[]) => ({ ai: true })),
    initializeAppCheck: vi.fn(),
    linkWithPopup: vi.fn(),
    linkWithCredential: vi.fn(),
    signInWithCredential: vi.fn(),
    signInAnonymously: vi.fn(async () => ({ user: { uid: "anon-1", isAnonymous: true, providerData: [] } })),
    onConfigUpdate: vi.fn(),
    activate: vi.fn(async () => true),
  };
});

vi.mock("firebase/app", () => ({ initializeApp: vi.fn(() => ({ name: "[DEFAULT]" })) }));
vi.mock("firebase/ai", () => ({ getAI: m.getAI }));
vi.mock("firebase/app-check", () => ({
  initializeAppCheck: m.initializeAppCheck,
  ReCaptchaEnterpriseProvider: class { constructor(public key: string) {} },
}));
vi.mock("firebase/firestore", () => ({ getFirestore: vi.fn(() => ({ db: true })) }));
vi.mock("firebase/remote-config", () => ({
  getRemoteConfig: vi.fn(() => ({ settings: {}, defaultConfig: {} })),
  fetchAndActivate: vi.fn(async () => true),
  getValue: vi.fn((_rc: unknown, key: string) => ({ asString: () => m.state.rcValues[key] ?? "" })),
  onConfigUpdate: m.onConfigUpdate,
  activate: m.activate,
}));
vi.mock("firebase/auth", () => ({
  initializeAuth: vi.fn(() => ({ get currentUser() { return m.state.currentUser; } })),
  indexedDBLocalPersistence: {},
  signInAnonymously: m.signInAnonymously,
  linkWithPopup: m.linkWithPopup,
  linkWithCredential: m.linkWithCredential,
  signInWithCredential: m.signInWithCredential,
  GoogleAuthProvider: m.GoogleAuthProvider,
  get browserPopupRedirectResolver() { m.state.resolverReads++; return { resolver: true }; },
}));

const ANON = { uid: "anon-1", isAnonymous: true, email: null, providerData: [] };
const GOOGLE = { uid: "anon-1", isAnonymous: false, email: "ada@example.com", providerData: [{ providerId: "google.com", email: "ada@example.com" }] };
const authError = (code: string) => Object.assign(new Error(code), { code });

async function load() {
  vi.resetModules();
  return import("./firebase");
}

beforeEach(() => {
  vi.stubEnv("VITE_FIREBASE_API_KEY", "test-key");
  vi.stubEnv("VITE_FIREBASE_PROJECT_ID", "distill-test");
  vi.stubEnv("VITE_FIREBASE_APP_ID", "1:2:web:3");
  vi.stubEnv("VITE_EXT_VARIANT", "");
  vi.stubEnv("VITE_APPCHECK_DEBUG_TOKEN", "");
  vi.stubEnv("VITE_RECAPTCHA_ENTERPRISE_SITE_KEY", "");
  m.state.currentUser = { ...ANON };
  m.state.resolverReads = 0;
  m.state.rcValues = {};
  m.state.observer = null;
  for (const f of [m.getAI, m.initializeAppCheck, m.linkWithPopup, m.linkWithCredential, m.signInWithCredential, m.onConfigUpdate, m.activate]) f.mockClear();
  m.GoogleAuthProvider.credential.mockClear();
  m.GoogleAuthProvider.credentialFromError.mockClear();
  m.onConfigUpdate.mockImplementation((_rc: unknown, o: typeof m.state.observer) => { m.state.observer = o; return () => undefined; });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("accountState", () => {
  it("anonymous, then google with the email; none when Firebase is absent", async () => {
    let fb = await load();
    expect(await fb.accountState()).toEqual({ kind: "anonymous" });
    m.state.currentUser = { ...GOOGLE };
    expect(await fb.accountState()).toEqual({ kind: "google", email: "ada@example.com" });
    vi.stubEnv("VITE_FIREBASE_API_KEY", "");
    fb = await load();
    expect(await fb.accountState()).toEqual({ kind: "none" });
  });
});

describe("linkGoogle on the web (popup)", () => {
  it("links with the popup resolver passed at link time and answers the Google account with its email", async () => {
    m.linkWithPopup.mockResolvedValue({ user: GOOGLE });
    const fb = await load();
    const r = await fb.linkGoogle();
    expect(r).toEqual({ ok: true, account: { kind: "google", email: "ada@example.com" } });
    expect(m.linkWithPopup).toHaveBeenCalledTimes(1);
    expect(m.linkWithPopup.mock.calls[0]?.[2]).toEqual({ resolver: true });
    expect(fb.linkSwitchedAccount(r)).toBe(false);
  });

  it("credential already in use: signs in with the error's credential, switches the uid and says so", async () => {
    m.linkWithPopup.mockRejectedValue(authError("auth/credential-already-in-use"));
    m.signInWithCredential.mockResolvedValue({ user: { ...GOOGLE, uid: "google-9" } });
    const fb = await load();
    const r = await fb.linkGoogle();
    expect(m.GoogleAuthProvider.credentialFromError).toHaveBeenCalled();
    expect(m.signInWithCredential).toHaveBeenCalledWith(expect.anything(), { providerId: "google.com", idToken: "from-error" });
    expect(r).toEqual({ ok: true, account: { kind: "google", email: "ada@example.com" } });
    expect(fb.linkSwitchedAccount(r)).toBe(true);
    expect(fb.LINK_WORDS.switched).toMatch(/switched/);
    expect((await fb.getFirebase())?.uid).toBe("google-9");
  });

  it("popup closed -> cancelled; operation not allowed -> unavailable; anything else -> other; the user stays", async () => {
    const fb = await load();
    m.linkWithPopup.mockRejectedValueOnce(authError("auth/popup-closed-by-user"));
    expect(await fb.linkGoogle()).toEqual({ ok: false, reason: "cancelled", words: fb.LINK_WORDS.cancelled });
    m.linkWithPopup.mockRejectedValueOnce(authError("auth/operation-not-allowed"));
    expect(await fb.linkGoogle()).toEqual({ ok: false, reason: "unavailable", words: fb.LINK_WORDS.notEnabled });
    m.linkWithPopup.mockRejectedValueOnce(authError("auth/network-request-failed"));
    expect(await fb.linkGoogle()).toMatchObject({ ok: false, reason: "other" });
    expect(m.signInWithCredential).not.toHaveBeenCalled();
    expect(await fb.accountState()).toEqual({ kind: "anonymous" });
  });

  it("no Firebase, the public build or no user: unavailable in plain words, nothing called", async () => {
    vi.stubEnv("VITE_EXT_VARIANT", "public");
    let fb = await load();
    expect(await fb.linkGoogle()).toMatchObject({ ok: false, reason: "unavailable" });
    vi.stubEnv("VITE_EXT_VARIANT", "");
    m.state.currentUser = null;
    m.signInAnonymously.mockRejectedValueOnce(authError("auth/admin-restricted-operation"));
    fb = await load();
    expect(await fb.linkGoogle()).toEqual({ ok: false, reason: "unavailable", words: fb.LINK_WORDS.noUser });
    expect(m.linkWithPopup).not.toHaveBeenCalled();
  });
});

describe("linkGoogle in the extension (offscreen document + hosted page)", () => {
  function inExtension(reply: unknown) {
    vi.stubGlobal("location", { protocol: "chrome-extension:", href: "chrome-extension://abc/sidepanel.html" });
    const sendMessage = vi.fn(async (_m: unknown) => reply);
    vi.stubGlobal("chrome", { runtime: { sendMessage } });
    return sendMessage;
  }

  it("links the hosted page's tokens with linkWithCredential; never reads or calls the popup resolver", async () => {
    const sendMessage = inExtension({ ok: true, idToken: "id-1", accessToken: "acc-1" });
    m.linkWithCredential.mockResolvedValue({ user: GOOGLE });
    const fb = await load();
    m.state.resolverReads = 0;
    const r = await fb.linkGoogle();
    expect(sendMessage).toHaveBeenCalledWith({ type: fb.GOOGLE_SIGNIN_REQUEST });
    expect(m.GoogleAuthProvider.credential).toHaveBeenCalledWith("id-1", "acc-1");
    expect(m.linkWithCredential).toHaveBeenCalledTimes(1);
    expect(r).toEqual({ ok: true, account: { kind: "google", email: "ada@example.com" } });
    expect(m.linkWithPopup).not.toHaveBeenCalled();
    expect(m.state.resolverReads).toBe(0);
  });

  it("already in use: switches with signInWithCredential; a closed popup on the hosted page is cancelled", async () => {
    inExtension({ ok: true, idToken: "id-1" });
    m.linkWithCredential.mockRejectedValue(authError("auth/credential-already-in-use"));
    m.signInWithCredential.mockResolvedValue({ user: { ...GOOGLE, uid: "google-9" } });
    let fb = await load();
    const r = await fb.linkGoogle();
    expect(fb.linkSwitchedAccount(r)).toBe(true);

    inExtension({ ok: false, code: "auth/popup-closed-by-user" });
    fb = await load();
    expect(await fb.linkGoogle()).toMatchObject({ ok: false, reason: "cancelled" });
    inExtension({ ok: false, code: "distill/no-page" });
    fb = await load();
    expect(await fb.linkGoogle()).toMatchObject({ ok: false, reason: "other" });
    expect(m.state.resolverReads).toBe(0);
  });
});

describe("App Check mode and AI Logic replay protection", () => {
  it("off: getAI without options; appCheckMode says off", async () => {
    const fb = await load();
    expect(await fb.appCheckMode()).toBe("off");
    expect(m.getAI).toHaveBeenCalledTimes(1);
    expect(m.getAI.mock.calls[0]).toHaveLength(1);
  });

  it("reCAPTCHA Enterprise: limited-use App Check tokens for AI Logic", async () => {
    vi.stubEnv("VITE_RECAPTCHA_ENTERPRISE_SITE_KEY", "site-key");
    const fb = await load();
    expect(await fb.appCheckMode()).toBe("recaptcha");
    expect(m.initializeAppCheck).toHaveBeenCalled();
    expect(m.getAI.mock.calls[0]?.[1]).toEqual({ useLimitedUseAppCheckTokens: true });
  });

  it("debug token (dev): debug mode, limited-use tokens too; absent Firebase: off", async () => {
    vi.stubEnv("VITE_APPCHECK_DEBUG_TOKEN", "debug-token-value");
    let fb = await load();
    expect(await fb.appCheckMode()).toBe("debug");
    expect(m.getAI.mock.calls[0]?.[1]).toEqual({ useLimitedUseAppCheckTokens: true });
    vi.stubEnv("VITE_FIREBASE_API_KEY", "");
    fb = await load();
    expect(await fb.appCheckMode()).toBe("off");
  });
});

describe("onRemoteConfigChange (realtime)", () => {
  it("an update activates, refreshes services.config in place, and calls onChange with the known keys", async () => {
    m.state.rcValues = { inference_mode: "prefer_on_device", recast_kinds: "summary" };
    const fb = await load();
    const onChange = vi.fn();
    const stop = fb.onRemoteConfigChange(onChange);
    await vi.waitFor(() => expect(m.state.observer).not.toBeNull());
    const services = await fb.getFirebase();
    expect(fb.remoteValue(services, "recast_kinds")).toBe("summary");
    m.state.rcValues = { inference_mode: "only_on_device", recast_kinds: "summary,steps" };
    await m.state.observer!.next({ getUpdatedKeys: () => new Set(["recast_kinds", "inference_mode", "not_a_distill_key"]) });
    expect(m.activate).toHaveBeenCalledTimes(1);
    expect(fb.remoteValue(services, "inference_mode")).toBe("only_on_device");
    expect(fb.remoteValue(services, "recast_kinds")).toBe("summary,steps");
    expect(onChange).toHaveBeenCalledWith(["recast_kinds", "inference_mode"]);
    stop();
    await m.state.observer!.next({ getUpdatedKeys: () => new Set(["recast_kinds"]) });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("no-op without Firebase and in the public build", async () => {
    vi.stubEnv("VITE_EXT_VARIANT", "public");
    let fb = await load();
    fb.onRemoteConfigChange(vi.fn())();
    vi.stubEnv("VITE_EXT_VARIANT", "");
    vi.stubEnv("VITE_FIREBASE_API_KEY", "");
    fb = await load();
    fb.onRemoteConfigChange(vi.fn())();
    await new Promise((r) => setTimeout(r, 0));
    expect(m.onConfigUpdate).not.toHaveBeenCalled();
  });
});
