// The Google link's extension side: the offscreen document frames the hosted page and believes only that page's
// window at that page's origin; the service worker takes the request only from Distill's own side panel.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { frameSignin } from "./signin";
import { GOOGLE_SIGNIN_REQUEST, OFFSCREEN_SIGNIN } from "../messages";

const URL_ = "https://distill-test.web.app/signin.html";
const ORIGIN = "https://distill-test.web.app";

/** happy-dom does not load frames: a stand-in document whose one frame has a window of its own. */
function fakeDoc() {
  const frame = { src: "", contentWindow: { postMessage: vi.fn() }, remove: vi.fn(), appended: false };
  const doc = { createElement: () => frame, body: { append: () => { frame.appended = true; } } } as unknown as Document;
  return { frame, doc };
}
/** A message to this window from `origin` and `source` (happy-dom's MessageEvent ignores `source`). */
function post(data: unknown, origin: string, source: unknown) {
  const e = new MessageEvent("message", { data, origin });
  Object.defineProperty(e, "source", { value: source });
  window.dispatchEvent(e);
}

describe("frameSignin (offscreen document)", () => {
  it("waits for the page's ready, sends start to its origin, and hands back only the tokens", async () => {
    const { frame, doc } = fakeDoc();
    const p = frameSignin({ url: URL_, doc });
    expect(frame.src).toBe(URL_);
    expect(frame.appended).toBe(true);
    const win = frame.contentWindow;
    post({ type: "distill:signin:ready" }, ORIGIN, win);
    expect(win.postMessage).toHaveBeenCalledWith({ type: "distill:signin:start" }, ORIGIN);
    post({ type: "distill:signin:result", ok: true, idToken: "id-1", accessToken: "acc-1", extra: "dropped" }, ORIGIN, win);
    expect(await p).toEqual({ ok: true, idToken: "id-1", accessToken: "acc-1" });
    expect(frame.remove).toHaveBeenCalled();
  });

  it("rejects a foreign origin and another window: their results are never believed", async () => {
    const { frame, doc } = fakeDoc();
    const p = frameSignin({ url: URL_, doc, readyMs: 50 });
    const win = frame.contentWindow;
    post({ type: "distill:signin:ready" }, "https://evil.example", win);
    post({ type: "distill:signin:result", ok: true, idToken: "forged" }, "https://evil.example", win);
    post({ type: "distill:signin:ready" }, ORIGIN, window);
    post({ type: "distill:signin:result", ok: true, idToken: "forged" }, ORIGIN, window);
    expect(win.postMessage).not.toHaveBeenCalled();
    expect(await p).toEqual({ ok: false, code: "distill/no-page" });
  });

  it("a page that never says ready (refused to be framed) ends early; a person who never chooses times out", async () => {
    expect(await frameSignin({ url: URL_, doc: fakeDoc().doc, readyMs: 10 })).toEqual({ ok: false, code: "distill/no-page" });
    const { frame, doc } = fakeDoc();
    const p = frameSignin({ url: URL_, doc, readyMs: 1000, signinMs: 10 });
    post({ type: "distill:signin:ready" }, ORIGIN, frame.contentWindow);
    expect(await p).toEqual({ ok: false, code: "distill/timeout" });
  });
});

describe("the service worker's sign-in relay", () => {
  const sent: unknown[] = [];
  let contexts = 0;
  const created = vi.fn();
  const closed = vi.fn();
  beforeEach(() => {
    sent.length = 0;
    contexts = 0;
    created.mockClear();
    closed.mockClear();
    (globalThis as { chrome?: unknown }).chrome = {
      runtime: {
        id: "ext",
        getURL: (p: string) => `chrome-extension://ext/${p}`,
        ContextType: { OFFSCREEN_DOCUMENT: "OFFSCREEN_DOCUMENT" },
        getContexts: async () => Array.from({ length: contexts }, () => ({})),
        sendMessage: async (m: unknown) => { sent.push(m); return { ok: true, idToken: "id-1" }; },
      },
      offscreen: {
        Reason: { WORKERS: "WORKERS", IFRAME_SCRIPTING: "IFRAME_SCRIPTING" },
        createDocument: async (o: unknown) => { created(o); contexts = 1; },
        closeDocument: async () => { closed(); contexts = 0; },
      },
    };
  });

  it("answers the side panel: opens the document for framing, relays, and closes it after", async () => {
    const { signinRequest } = await import("./host");
    const reply = vi.fn();
    const taken = signinRequest({ type: GOOGLE_SIGNIN_REQUEST }, { id: "ext", url: "chrome-extension://ext/sidepanel.html" }, reply);
    expect(taken).toBe(true);
    await vi.waitFor(() => expect(reply).toHaveBeenCalledWith({ ok: true, idToken: "id-1" }));
    expect(created.mock.calls[0]?.[0]).toMatchObject({ url: "offscreen.html", reasons: ["WORKERS", "IFRAME_SCRIPTING"] });
    expect(sent).toEqual([{ type: OFFSCREEN_SIGNIN }]);
    await vi.waitFor(() => expect(closed).toHaveBeenCalledTimes(1));
  });

  it("never takes the request from a content script, a site or another extension", async () => {
    const { signinRequest } = await import("./host");
    const reply = vi.fn();
    const tab = { id: 3 } as chrome.tabs.Tab;
    expect(signinRequest({ type: GOOGLE_SIGNIN_REQUEST }, { id: "ext", url: "https://evil.example/", tab }, reply)).toBe(false);
    expect(signinRequest({ type: GOOGLE_SIGNIN_REQUEST }, { id: "other", url: "chrome-extension://other/x.html" }, reply)).toBe(false);
    expect(signinRequest({ type: "distill:rates" }, { id: "ext", url: "chrome-extension://ext/sidepanel.html" }, reply)).toBe(false);
    expect(created).not.toHaveBeenCalled();
    expect(reply).not.toHaveBeenCalled();
  });
});
