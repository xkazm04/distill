// While a page opens, and when it cannot, the person stays in the workbench frame and is never left at a dead end.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { App } = await import("./App");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let el: HTMLElement;
const q = (id: string) => el.querySelector(`[data-testid="${id}"]`);

beforeEach(() => {
  location.hash = "";
  el = document.body.appendChild(document.createElement("div"));
  root = createRoot(el);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  el.remove();
  location.hash = "";
  vi.unstubAllGlobals();
});

describe("opening a page", () => {
  it("shows one status line and the skeleton inside the workbench frame, with the pages and the way home", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined))); // the example never arrives
    location.hash = "#/demo/article/focus";
    await act(async () => root!.render(<App />));
    const frame = q("page-opening");
    expect(frame).toBeTruthy();
    expect(frame?.querySelector('[role="status"]')?.textContent).toBe("Opening the page...");
    expect(frame?.querySelector('[data-testid="skeleton"]')).toBeTruthy();
    expect(frame?.querySelector("h1")?.textContent).toBe("A cluttered article");
    expect(frame?.querySelector('.ws-home')?.getAttribute("href")).toBe("#/");
    expect(frame?.querySelectorAll(".ws-pages a").length).toBeGreaterThanOrEqual(4);
  });

  it("a missing example offers the examples instead of a dead end", async () => {
    location.hash = "#/demo/nope/focus";
    await act(async () => root!.render(<App />));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(q("page-missing")?.textContent).toContain("This example is not here. Pick one:");
    for (const id of ["form", "guide", "article", "pricing"]) expect(q(`demo-${id}`)).toBeTruthy();
    expect(el.querySelector("h1")?.textContent).toBe("Example not found");
  });
});
