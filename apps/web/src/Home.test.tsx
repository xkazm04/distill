import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EXTENSION_STEPS_URL, Home, PRIVACY_URL } from "./Home";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement | null = null;
afterEach(() => { host?.remove(); host = null; });

async function paste(text: string, onPaste = vi.fn()) {
  host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(async () => root.render(<Home onPaste={onPaste} />));
  const area = host.querySelector("textarea") as HTMLTextAreaElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(area, text);
    area.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => { (host?.querySelector("form") as HTMLFormElement).requestSubmit(); });
  return { note: host.querySelector('[data-testid="home-note"]'), onPaste, root };
}

describe("Home paste note", () => {
  it("answers a pasted URL with an action: paste the text, or follow the build-it-yourself steps", async () => {
    const { note, onPaste } = await paste("https://example.cz/form");
    expect(onPaste).not.toHaveBeenCalled();
    expect(note?.textContent).toContain("Copy the page text and paste it here");
    expect(note?.textContent).not.toMatch(/Install/);
    expect(note?.querySelector("a")?.getAttribute("href")).toBe(EXTENSION_STEPS_URL);
  });

  it("points the footer at the same steps", async () => {
    await paste("");
    const foot = host?.querySelector(".home-foot a");
    expect(foot?.getAttribute("href")).toBe(EXTENSION_STEPS_URL);
  });

  it("links the privacy policy from the footer", async () => {
    await paste("");
    const link = host?.querySelector('.home-foot [data-testid="privacy-link"]');
    expect(link?.getAttribute("href")).toBe(PRIVACY_URL);
    expect(link?.textContent).toBe("Privacy policy");
  });

  it("passes pasted text on", async () => {
    const { onPaste, note } = await paste("Dear Ms Novak, your permit expires on 1 March.");
    expect(note).toBeNull();
    expect(onPaste).toHaveBeenCalledOnce();
  });
});

describe("Home start card", () => {
  it("is ONE card: paste with the primary action, then the PDF and the photo as secondary doors", async () => {
    host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => root.render(<Home onPaste={vi.fn()} onPdf={vi.fn()} onLetter={vi.fn()} />));
    const card = host.querySelector('[data-testid="start-card"]');
    expect(card?.querySelectorAll(".btn-primary")).toHaveLength(1);
    expect(card?.querySelector(".btn-primary")?.textContent).toBe("Make it clear");
    expect(card?.querySelector('[data-testid="open-pdf"]')?.textContent).toContain("Open a PDF form");
    expect(card?.querySelector('[data-testid="open-letter"]')?.textContent).toContain("Photo of a letter");
    expect(host.querySelectorAll('[data-testid="start-privacy"]')).toHaveLength(1);
  });

  it("names each example by what it does", async () => {
    await paste("");
    expect(host?.querySelector('[data-testid="demo-form"] .demo-go')?.textContent).toContain("Fill it in");
    expect(host?.querySelector('[data-testid="demo-article"] .demo-go')?.textContent).toContain("Read it");
    expect(host?.querySelector('[data-testid="demo-pricing"] .demo-go')?.textContent).toContain("See the layout");
    expect(host?.querySelector("#examples-h")?.textContent).toBe("Try an example");
  });

  it("tells the privacy story once: How it works, in short lines", async () => {
    await paste("");
    const steps = Array.from(host?.querySelectorAll(".how-step p") ?? []).map((p) => p.textContent ?? "");
    expect(steps).toHaveLength(3);
    for (const s of steps) expect(s.split(/\s+/).length).toBeLessThanOrEqual(12);
    expect(host?.querySelector(".home-foot")?.textContent).not.toContain("stays on your device");
  });
});

describe("Home letter door", () => {
  async function render(onLetter = vi.fn()) {
    host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    await act(async () => root.render(<Home onPaste={vi.fn()} onLetter={onLetter} />));
    return onLetter;
  }
  async function choose(file: File) {
    const input = host?.querySelector('[data-testid="open-letter"] input') as HTMLInputElement;
    Object.defineProperty(input, "files", { configurable: true, value: [file] });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
  }

  it("offers to read a letter from a photo, taken or chosen, on this device first", async () => {
    await render();
    const card = host?.querySelector('[data-testid="letter-card"]');
    expect(card?.textContent).toContain("Photo of a letter");
    // One privacy caption for both file doors: read here first, and the cloud only with the person's yes.
    expect(host?.querySelector('[data-testid="start-privacy"]')?.textContent).toBe(
      "Files are read on this device first. A photo goes to the cloud only if you say yes.");
    const input = card?.querySelector("input[type=file]");
    expect(input?.getAttribute("accept")).toBe("image/*");
    expect(input?.hasAttribute("capture")).toBe(false); // a phone offers camera OR a photo already taken
  });

  it("passes a chosen photo on", async () => {
    const onLetter = await render();
    const file = new File([new Uint8Array([1])], "letter.jpg", { type: "image/jpeg" });
    await choose(file);
    expect(onLetter).toHaveBeenCalledWith(file);
  });

  it("refuses a file that is not a photo, plainly, and stays home", async () => {
    const onLetter = await render();
    await choose(new File(["%PDF"], "letter.pdf", { type: "application/pdf" }));
    expect(onLetter).not.toHaveBeenCalled();
    expect(host?.querySelector('[data-testid="letter-note"]')?.textContent).toContain("not a photo");
  });

  it("has no letter card when the host gives no way to read one", async () => {
    await paste("");
    expect(host?.querySelector('[data-testid="letter-card"]')).toBeNull();
  });
});
