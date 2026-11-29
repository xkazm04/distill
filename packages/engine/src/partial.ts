// Spark hackathon-eligibility WP2 (contract; the AI core builder fills it). Streaming a JSON answer: while the model is
// still writing, show the one free-text field a person is waiting for (an Ask answer, a letter's summary) as plain
// text. The preview is never trusted: when the stream ends the whole answer goes through its door as before, and the
// door's verdict replaces the preview.

const SIMPLE_ESCAPES: Record<string, string> = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };

/** A JSON string starting just after its opening quote at `i`: the decoded text so far, where it ended (the index
 *  after the closing quote) and whether the closing quote was reached. A half-written escape at the end is left out,
 *  and so is a lone high surrogate whose second half has not arrived yet. */
function readString(text: string, i: number): { value: string; end: number; closed: boolean } {
  let value = "";
  while (i < text.length) {
    const c = text[i]!;
    if (c === '"') return { value, end: i + 1, closed: true };
    if (c !== "\\") { value += c; i++; continue; }
    const e = text[i + 1];
    if (e === undefined) break; // a lone backslash at the cut
    if (e === "u") {
      const hex = text.slice(i + 2, i + 6);
      if (hex.length < 4) break; // \u12 at the cut
      if (!/^[0-9a-fA-F]{4}$/.test(hex)) { i += 6; continue; } // not JSON: skip it rather than show garbage
      value += String.fromCharCode(parseInt(hex, 16));
      i += 6;
      continue;
    }
    value += SIMPLE_ESCAPES[e] ?? e;
    i += 2;
  }
  // The stream stopped inside the string.
  const last = value.charCodeAt(value.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) value = value.slice(0, -1);
  return { value, end: text.length, closed: false };
}

/**
 * The value of the string field `key` in a JSON text that may stop anywhere: the decoded text so far, or "" when the
 * key has not started. Escapes (\" \\ \n \uXXXX) are decoded; a half-written escape at the end is left out.
 */
export function partialJsonString(text: string, key: string): string {
  let depth = 0;
  let i = 0;
  while (i < text.length) {
    const c = text[i]!;
    if (c === "{" || c === "[") { depth++; i++; continue; }
    if (c === "}" || c === "]") { depth--; i++; continue; }
    if (c !== '"') { i++; continue; }
    const s = readString(text, i + 1);
    if (!s.closed) return ""; // a key (or another value) still being written
    i = s.end;
    let j = i;
    while (j < text.length && /\s/.test(text[j]!)) j++;
    if (text[j] !== ":") continue; // a value, not a key
    if (depth !== 1 || s.value !== key) { i = j + 1; continue; }
    j++;
    while (j < text.length && /\s/.test(text[j]!)) j++;
    if (text[j] !== '"') return ""; // not started yet, or not a string (null, a number)
    return readString(text, j + 1).value;
  }
  return "";
}
