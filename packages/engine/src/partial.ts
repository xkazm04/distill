// Spark hackathon-eligibility WP2 (contract; the AI core builder fills it). Streaming a JSON answer: while the model is
// still writing, show the one free-text field a person is waiting for (an Ask answer, a letter's summary) as plain
// text. The preview is never trusted: when the stream ends the whole answer goes through its door as before, and the
// door's verdict replaces the preview.

/**
 * The value of the string field `key` in a JSON text that may stop anywhere: the decoded text so far, or "" when the
 * key has not started. Escapes (\" \\ \n \uXXXX) are decoded; a half-written escape at the end is left out.
 */
export function partialJsonString(text: string, key: string): string {
  void text;
  void key;
  return "";
}
