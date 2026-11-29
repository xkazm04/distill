import { describe, expect, it } from "vitest";
import { extractPage } from "@distill/engine";
import { fromPaste, MAX_PDF_BYTES, readPdfFile } from "./sources";

describe("pasted text gets a name and a language", () => {
  const letter = "Vážená paní Nováková, oznamujeme Vám, že Vaše žádost o prodloužení pobytu byla přijata. "
    + "Je nutné doložit kopii cestovního pasu a potvrzení o ubytování do 15. 12. 2026, jinak bude řízení zastaveno.";

  it("names it by its first six words, not 'Pasted page', and reads its language from its own words", () => {
    const p = fromPaste(letter);
    expect(p.name).toBe("Vážená paní Nováková, oznamujeme Vám, že...");
    const doc = new DOMParser().parseFromString(p.html, "text/html");
    expect(doc.title).toBe(p.name);
    expect(extractPage(doc, p.url).lang).toBe("cs"); // no UND tag
  });

  it("leaves the language unsaid when the text is too short to tell", () => {
    const p = fromPaste("Call me back.");
    expect(p.name).toBe("Call me back.");
    expect(new DOMParser().parseFromString(p.html, "text/html").documentElement.hasAttribute("lang")).toBe(false);
  });

  it("names pasted HTML by its title, else its first words", () => {
    expect(fromPaste("<html><head><title>Žádost o pas</title></head><body><p>Text</p></body></html>").name).toBe("Žádost o pas");
    expect(fromPaste("<div><p>One two three four five six seven</p></div>").name).toBe("One two three four five six...");
  });
});

const file = (text: string, name = "zadost.pdf") => new File([text], name, { type: "application/pdf" });

describe("opening a PDF from this device", () => {
  it("reads a PDF into memory and keeps its name for the screen", async () => {
    const pdf = await readPdfFile(file("%PDF-1.7\n%âãÏÓ\n1 0 obj<<>>endobj\n%%EOF"));
    expect(pdf.name).toBe("zadost.pdf");
    expect(new TextDecoder().decode(pdf.bytes.subarray(0, 8))).toBe("%PDF-1.7");
  });

  it("says in plain words when the file is not a PDF", async () => {
    await expect(readPdfFile(file("<html>hello</html>", "page.html"))).rejects.toThrow("This file is not a PDF. Choose a PDF form.");
  });

  it("says in plain words when the file is too large, before reading it", async () => {
    const big = { size: MAX_PDF_BYTES + 1, name: "big.pdf", arrayBuffer: () => { throw new Error("read"); } } as unknown as File;
    await expect(readPdfFile(big)).rejects.toThrow("This file is larger than 50 MB.");
  });
});
