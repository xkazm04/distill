// Choosing a photo on Home opens the letter view at #/letter; the photo itself is never in the URL.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./ai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./ai")>()),
  run: vi.fn(async () => ({ data: { summary: "Pay the fee.", actions: [] }, source: "on_device", ms: 900, reason: "Runs on this device." })),
  localModelState: vi.fn(async () => "available"),
}));
vi.mock("./photo", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./photo")>()),
  photoToJpeg: vi.fn(async () => ({ mimeType: "image/jpeg", data: "QUJD", width: 10, height: 10 })),
}));

const { App, parseHash } = await import("./App");

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let el: HTMLElement;
async function settle(): Promise<void> {
  for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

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
});

describe("the letter route", () => {
  it("parses #/letter", () => {
    expect(parseHash("#/letter")).toEqual({ kind: "letter" });
  });

  it("shows Home at #/letter when no photo was chosen in this tab", async () => {
    location.hash = "#/letter";
    await act(async () => root!.render(<App />));
    expect(el.querySelector('[data-testid="letter-card"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="letter-view"]')).toBeNull();
  });

  it("opens the letter view when a photo is chosen, and reads it", async () => {
    await act(async () => root!.render(<App />));
    const input = el.querySelector('[data-testid="open-letter"] input') as HTMLInputElement;
    Object.defineProperty(input, "files", { configurable: true, value: [new File([new Uint8Array([1])], "IMG_1.jpg", { type: "image/jpeg" })] });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await settle();
    expect(location.hash).toBe("#/letter");
    expect(el.querySelector('[data-testid="letter-view"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="letter-summary"]')?.textContent).toBe("Pay the fee.");
    expect(location.href).not.toContain("IMG_1");

    await act(async () => { (el.querySelector('[data-testid="letter-another"]') as HTMLButtonElement).click(); });
    await settle();
    expect(el.querySelector('[data-testid="letter-card"]')).toBeTruthy();
  });
});
