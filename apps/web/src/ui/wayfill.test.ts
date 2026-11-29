import { describe, expect, it } from "vitest";
import type { FieldStructure, FormStructure } from "@distill/engine";
import { basicFormat, basicWizard, cleanLabel, errorNote, formatCaption, originChip, usefulFormat } from "./Wayfill";

const field = (f: Partial<FieldStructure> & Pick<FieldStructure, "fieldId" | "label">): FieldStructure => ({ kind: "text", required: false, ...f });

const structure: FormStructure = {
  fingerprint: "fp",
  url: "https://mv.example/zadost",
  lang: "cs",
  title: "Žádost",
  fields: [
    field({ fieldId: "jmeno", label: "Jméno", required: true, hint: "Jak je v pasu" }),
    field({ fieldId: "rc", label: "Rodné číslo", placeholder: "900101/1234", pattern: "[0-9]{6}/?[0-9]{3,4}" }),
    field({ fieldId: "psc", label: "PSČ", pattern: "[0-9]{5}" }),
    field({ fieldId: "datum", label: "Datum narození", kind: "date" }),
    field({ fieldId: "email", label: "E-mail", kind: "email" }),
  ],
};

describe("basicWizard (no AI)", () => {
  const w = basicWizard(structure, "en");

  it("titles each step with the form's own label, with no wrapper and no boilerplate explanation", () => {
    expect(w.steps.map((s) => s.question)).toEqual(["Jméno", "Rodné číslo", "PSČ", "Datum narození", "E-mail"]);
    for (const s of w.steps) {
      expect(s.explanation).toBe("");
      expect(s.question).not.toMatch(/What is your|Fill in/i);
    }
    expect(w.steps.map((s) => s.fieldIds)).toEqual(structure.fields.map((f) => [f.fieldId]));
  });

  it("cleans the required mark off a label and keeps the words after it as the format", () => {
    expect(cleanLabel("Datum narození * ve tvaru DD.MM.RRRR")).toEqual({ title: "Datum narození", hint: "ve tvaru DD.MM.RRRR" });
    expect(cleanLabel("Jméno *")).toEqual({ title: "Jméno" });
    expect(cleanLabel("Příjmení:")).toEqual({ title: "Příjmení" });
    expect(cleanLabel("*")).toEqual({ title: "*" });
    const s: FormStructure = { ...structure, fields: [field({ fieldId: "d", label: "Datum narození * ve tvaru DD.MM.RRRR" })] };
    expect(basicWizard(s, "en").steps[0]).toMatchObject({ question: "Datum narození", expectedFormat: "ve tvaru DD.MM.RRRR" });
  });

  it("keeps the expected format from the placeholder, the pattern or the kind", () => {
    expect(w.steps.map((s) => s.expectedFormat)).toEqual([undefined, "900101/1234", "5 digits", "A date", "An email address, like name@example.com"]);
    expect(w.steps[0]).not.toHaveProperty("expectedFormat");
    expect(w.steps[1]?.example).toBe("900101/1234");
    expect(basicFormat(field({ fieldId: "x", label: "x", pattern: "\\d{9,10}" }))).toBe("9 to 10 digits");
  });
});

describe("origin chip", () => {
  it("says no AI was used for basic steps and keeps the saved-guide wording", () => {
    expect(originChip({ kind: "basic", why: "AI is off." })).toEqual({ text: "No AI used", title: "AI is off. These steps use the form's own labels." });
    expect(originChip({ kind: "cache" }).text).toBe("Saved guide (no AI used)");
  });
});

describe("errorNote (a page's error with no explanation)", () => {
  it("says the explanation needs the model on this device, in words for each model state", () => {
    expect(errorNote("unavailable")).toBe("Explaining this message needs the model on this device, and there is none here. This is the form's own message, as written.");
    expect(errorNote("downloadable")).toMatch(/needs the model on this device\. Download it/);
    expect(errorNote("downloading")).toMatch(/still downloading/);
    expect(errorNote("checking")).toMatch(/^Checking/);
    for (const s of ["unavailable", "downloadable", "downloading", "checking"] as const) expect(errorNote(s)).not.toMatch(/cloud/i);
  });
});

describe("the format caption (display only; the door keeps the model's words)", () => {
  it("drops a format that says nothing, and the format that only repeats the example", () => {
    for (const generic of ["Text", "text.", "String", "any", "Free text", "Number"]) expect(usefulFormat({ expectedFormat: generic }), generic).toBeUndefined();
    expect(usefulFormat({ expectedFormat: "123456/7890", example: "123456/7890" })).toBeUndefined();
    expect(usefulFormat({ expectedFormat: "DD.MM.YYYY" })).toBe("DD.MM.YYYY");
  });

  it("says format and example as one line", () => {
    expect(formatCaption({ expectedFormat: "DD.MM.YYYY", example: "01.02.1990" })).toBe("DD.MM.YYYY, e.g. 01.02.1990");
    expect(formatCaption({ expectedFormat: "Text", example: "Olena" })).toBe("e.g. Olena");
    expect(formatCaption({ expectedFormat: "123456/7890", example: "123456/7890" })).toBe("e.g. 123456/7890");
    expect(formatCaption({ expectedFormat: "Text" })).toBeUndefined();
    expect(formatCaption({})).toBeUndefined();
  });
});
