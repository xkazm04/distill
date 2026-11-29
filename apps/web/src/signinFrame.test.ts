// The hosted sign-in page's door: it answers only Distill's extension (origin and window), and sends only the tokens.
import { describe, expect, it, vi } from "vitest";
import { signinListener } from "./signinFrame";
import { extensionOrigin, isSigninResult, signinPageUrl } from "./signinProtocol";

const EXT = extensionOrigin("abcdefghijklmnopabcdefghijklmnop");
const start = { type: "distill:signin:start" };

function setup(signIn = vi.fn(async () => ({ idToken: "id-1", accessToken: "acc-1" }))) {
  const parent = { postMessage: vi.fn() };
  const listener = signinListener({ extensionOrigin: EXT, parent, signIn });
  const event = (origin: string, source: unknown = parent, data: unknown = start) => ({ origin, source, data }) as unknown as MessageEvent;
  return { parent, signIn, listener, event };
}

describe("the sign-in page", () => {
  it("signs in for the extension's offscreen parent and posts only the tokens to its origin", async () => {
    const { parent, signIn, listener, event } = setup();
    listener(event(EXT));
    await vi.waitFor(() => expect(parent.postMessage).toHaveBeenCalled());
    expect(signIn).toHaveBeenCalledTimes(1);
    expect(parent.postMessage).toHaveBeenCalledWith({ type: "distill:signin:result", ok: true, idToken: "id-1", accessToken: "acc-1" }, EXT);
  });

  it("ignores a foreign origin, another window, and anything that is not a start", async () => {
    const { parent, signIn, listener, event } = setup();
    listener(event("https://evil.example"));
    listener(event("chrome-extension://someotherextensionidxxxxxxxxxxxx"));
    listener(event(EXT, { postMessage: vi.fn() }));
    listener(event(EXT, parent, { type: "something" }));
    await new Promise((r) => setTimeout(r, 0));
    expect(signIn).not.toHaveBeenCalled();
    expect(parent.postMessage).not.toHaveBeenCalled();
  });

  it("a failed popup answers its code only", async () => {
    const { parent, listener, event } = setup(vi.fn(async () => { throw Object.assign(new Error("closed"), { code: "auth/popup-closed-by-user" }); }));
    listener(event(EXT));
    await vi.waitFor(() => expect(parent.postMessage).toHaveBeenCalled());
    expect(parent.postMessage).toHaveBeenCalledWith({ type: "distill:signin:result", ok: false, code: "auth/popup-closed-by-user" }, EXT);
  });
});

describe("the protocol", () => {
  it("accepts a result with a token or a code, nothing else; the page URL follows the project id", () => {
    expect(isSigninResult({ type: "distill:signin:result", ok: true, idToken: "x" })).toBe(true);
    expect(isSigninResult({ type: "distill:signin:result", ok: true, idToken: "" })).toBe(false);
    expect(isSigninResult({ type: "distill:signin:result", ok: false, code: "auth/x" })).toBe(true);
    expect(isSigninResult({ type: "other", ok: true, idToken: "x" })).toBe(false);
    expect(signinPageUrl("distill-hybrid-ai")).toBe("https://distill-hybrid-ai.web.app/signin.html");
    expect(signinPageUrl(undefined)).toBeNull();
    expect(signinPageUrl("evil.example/x")).toBeNull();
  });
});
