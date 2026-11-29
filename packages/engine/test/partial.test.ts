// Spark WP2: the streamed preview of one free-text field. A stream can stop at any character; the preview never shows
// half an escape, never mistakes a value or a nested key for the field, and is "" until the field's text starts.
import { describe, expect, it } from "vitest";
import { partialJsonString } from "../src/index.js";

const full = '{"blockId":"b2","answer":"Tax is due on \\"31 March\\".\\nPay at the café.","sentence":"x"}';

describe("partialJsonString", () => {
  it("reads the whole field from a finished answer, escapes decoded", () => {
    expect(partialJsonString(full, "answer")).toBe('Tax is due on "31 March".\nPay at the café.');
    expect(partialJsonString(full, "blockId")).toBe("b2");
  });

  it("is empty while the key is cut mid-way, or before its value starts", () => {
    expect(partialJsonString('{"blockId":"b2","ans', "answer")).toBe("");
    expect(partialJsonString('{"blockId":"b2","answer"', "answer")).toBe("");
    expect(partialJsonString('{"blockId":"b2","answer": ', "answer")).toBe("");
    expect(partialJsonString("", "answer")).toBe("");
  });

  it("grows with the value as it is cut mid-way", () => {
    expect(partialJsonString('{"answer":"', "answer")).toBe("");
    expect(partialJsonString('{"answer":"Tax is d', "answer")).toBe("Tax is d");
  });

  it("leaves out a half-written escape and keeps text after an escaped quote", () => {
    expect(partialJsonString('{"answer":"on \\', "answer")).toBe("on ");
    expect(partialJsonString('{"answer":"on \\"31', "answer")).toBe('on "31');
    expect(partialJsonString('{"answer":"caf\\u00', "answer")).toBe("caf");
    expect(partialJsonString('{"answer":"caf\\u00e9', "answer")).toBe("café");
  });

  it("decodes é written plainly or as \\u, and a surrogate pair only once both halves arrived", () => {
    expect(partialJsonString('{"answer":"é"}', "answer")).toBe("é");
    expect(partialJsonString('{"answer":"\\u00e9"}', "answer")).toBe("é");
    expect(partialJsonString('{"answer":"ok \\ud83d', "answer")).toBe("ok ");
    expect(partialJsonString('{"answer":"ok \\ud83d\\ude00', "answer")).toBe("ok 😀");
  });

  it("skips other keys, nested objects and a value that only looks like the key", () => {
    const t = '{"meta":{"answer":"inner"},"sentence":"the \\"answer\\": is here","answer":"outer';
    expect(partialJsonString(t, "answer")).toBe("outer");
    expect(partialJsonString('{"note":"answer","answer":"yes"}', "answer")).toBe("yes");
  });

  it("tolerates a fence before the JSON and is empty for a non-string value", () => {
    expect(partialJsonString('```json\n{"summary":"A fine', "summary")).toBe("A fine");
    expect(partialJsonString('{"answer":null}', "answer")).toBe("");
    expect(partialJsonString('{"other":"x"}', "answer")).toBe("");
  });
});
