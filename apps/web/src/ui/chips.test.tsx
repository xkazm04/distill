// U-24: the source chip is a button. Its label (where it ran) is always visible; the reason (why it ran there) is its
// description and opens on a tap or Enter, not only on hover, so touch and keyboard users can read it.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SourceChip } from "./chips";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => { host = document.createElement("div"); document.body.append(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

const REASON = "Ran in the cloud: the model on this device is not downloaded yet. The page text was sent, not your own details.";

describe("SourceChip", () => {
  it("is a button named by where it ran, described by why", () => {
    act(() => root.render(<SourceChip meta={{ source: "in_cloud", reason: REASON, ms: 2100 }} />));
    const chip = host.querySelector<HTMLButtonElement>("[data-testid=source-chip]")!;
    expect(chip.tagName).toBe("BUTTON");
    expect(chip.type).toBe("button");
    expect(chip.getAttribute("aria-label")).toBe("In the cloud");
    expect(chip.classList.contains("chip-in_cloud")).toBe(true);
    const tip = document.getElementById(chip.getAttribute("aria-describedby")!)!;
    expect(tip.getAttribute("role")).toBe("tooltip");
    expect(tip.textContent).toBe(`${REASON} (2.1 s)`);
  });

  it("opens on press, closes on a second press and on Escape", () => {
    act(() => root.render(<SourceChip meta={{ source: "on_device", reason: "Ran on this device. Nothing was sent.", ms: 900 }} />));
    const chip = host.querySelector<HTMLButtonElement>("[data-testid=source-chip]")!;
    const tip = host.querySelector<HTMLElement>("[data-testid=source-reason]")!;
    expect(chip.getAttribute("aria-expanded")).toBe("false");
    expect(tip.dataset.open).toBeUndefined(); // follows hover and keyboard focus until pressed
    act(() => chip.click());
    expect(chip.getAttribute("aria-expanded")).toBe("true");
    expect(tip.dataset.open).toBe("true");
    act(() => chip.click());
    expect(tip.dataset.open).toBe("false");
    act(() => chip.click());
    act(() => { chip.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(tip.dataset.open).toBe("false");
    expect(chip.getAttribute("aria-expanded")).toBe("false");
  });
});
