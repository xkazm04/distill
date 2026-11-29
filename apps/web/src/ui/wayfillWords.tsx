// "What does this mean?" on a step's form label, and "My form words" (spark 2026-11-29, WP3).
//
// The label is the form's own words (structure), never a value, so explaining it is the explainField task: structure
// class, cloud-eligible, on the device first. What can be saved to Firestore (users/{uid}/glossary/{termId}) is only
// that label and the model's plain explanation of it: never an answer, never what the person typed, never page text
// the person selected (that is explainTerm, device-only and never saved).
import { useCallback, useEffect, useState } from "react";
import type { FieldStructure, FormStructure, GlossaryDoc } from "@distill/engine";
import { aiWords, run } from "../ai";
import { GLOSSARY_PLAIN_MAX, glossaryReady, glossaryTerm, glossaryTermId, listGlossary, saveGlossaryTerm } from "./data";
import { engine } from "./engine";
import { SourceChip, type AiMeta } from "./chips";

/** The explanation of one label: asking, the plain text with where it ran, or the plain words for why there is none. */
type Meaning =
  | { status: "busy" }
  | { status: "done"; text: string; meta: AiMeta }
  | { status: "none"; why: string; meta?: AiMeta; leftOut?: boolean };

const byTerm = (a: GlossaryDoc, b: GlossaryDoc) => a.term.localeCompare(b.term);
const same = (a: GlossaryDoc, term: string, lang: string) => a.lang === lang && a.term.toLowerCase() === term.toLowerCase();

/** This person's saved form words. `ready` is false without Firestore or a signed-in uid (public build, no auth):
 *  then Save and the list are hidden. */
export function useFormWords() {
  const [ready, setReady] = useState(false);
  const [words, setWords] = useState<GlossaryDoc[]>([]);
  useEffect(() => {
    let live = true;
    void (async () => {
      if (!(await glossaryReady())) return;
      const list = await listGlossary().catch(() => [] as GlossaryDoc[]);
      if (live) { setReady(true); setWords([...list].sort(byTerm)); }
    })();
    return () => { live = false; };
  }, []);
  /** Saves a label and its explanation; returns false when the write failed. */
  const save = useCallback(async (label: string, plain: string, lang: string): Promise<boolean> => {
    const term = glossaryTerm(label);
    if (!term || !plain) return false;
    const doc: GlossaryDoc = { term, plain: plain.slice(0, GLOSSARY_PLAIN_MAX), lang };
    try {
      await saveGlossaryTerm(await glossaryTermId(term, lang), doc);
    } catch {
      return false;
    }
    setWords((ws) => [...ws.filter((w) => !same(w, term, lang)), doc].sort(byTerm));
    return true;
  }, []);
  return { ready, words, save };
}

export type FormWords = ReturnType<typeof useFormWords>;

/** "What does this mean?" for one field's label on the form, its explanation with where it ran, and Save. */
export function FieldMeaning({ structure, field, readerLang, words }: {
  structure: FormStructure; field: FieldStructure; readerLang: string; words: FormWords;
}) {
  const [meaning, setMeaning] = useState<Meaning | null>(null);
  const [saved, setSaved] = useState<"no" | "busy" | "yes" | "failed">("no");
  const lang = structure.lang;
  const term = glossaryTerm(field.label);
  const already = words.words.some((w) => same(w, term, lang));

  async function ask() {
    setMeaning({ status: "busy" });
    setSaved("no");
    try {
      // The prompt carries the form's structure only (labels, kinds, options), never a value.
      const prompt = await engine.prompts.explainField(structure, field.fieldId, readerLang);
      const r = await run<unknown>("explainField", prompt, null, { structure, fieldId: field.fieldId, readerLang });
      const meta: AiMeta = { source: r.source, reason: r.reason, ms: r.ms };
      // The one door for this answer: plain text only, no markup or links, two sentences at most.
      const door = engine.parseExplanation(r.data);
      setMeaning(door.kind === "explained"
        ? { status: "done", text: door.text, meta }
        : door.why === "invalid"
          ? { status: "none", why: "1 explanation left out: it was not plain text.", meta, leftOut: true }
          : { status: "none", why: "No explanation came back this time.", meta });
    } catch (e) {
      setMeaning({ status: "none", why: aiWords(e) });
    }
  }

  async function save(text: string) {
    setSaved("busy");
    setSaved((await words.save(field.label, text, lang)) ? "yes" : "failed");
  }

  if (!term) return null;
  return (
    <div className="wf-meaning" data-testid="meaning" data-field={field.fieldId}>
      {(!meaning || meaning.status === "none") && (
        <button type="button" className="btn btn-small btn-link" onClick={() => void ask()} data-testid="meaning-ask">What does this mean?</button>
      )}
      {meaning?.status === "busy" && <small className="muted" role="status">Explaining "{term}"...</small>}
      {meaning?.status === "none" && (
        <small className="muted" role="status" data-testid={meaning.leftOut ? "meaning-left-out" : "meaning-none"}>
          {meaning.why} {meaning.meta && <SourceChip meta={meaning.meta} />}
        </small>
      )}
      {meaning?.status === "done" && (
        <div className="notice" role="status">
          <p><span data-testid="meaning-text">{meaning.text}</span> <SourceChip meta={meaning.meta} /></p>
          {words.ready && (
            saved === "yes" || (already && saved === "no")
              ? <p className="muted" data-testid="meaning-saved">In your form words.</p>
              : (
                <p>
                  <button type="button" className="btn btn-small" disabled={saved === "busy"} onClick={() => void save(meaning.text)} data-testid="meaning-save">Save to my form words</button>
                  {" "}<small className="muted">Saves this label and its explanation to your account. Never your answers.</small>
                  {saved === "failed" && <small className="muted" role="alert" data-testid="meaning-save-failed"> Could not save it this time.</small>}
                </p>
              )
          )}
        </div>
      )}
    </div>
  );
}

/** "My form words": the labels this person saved with their explanations, folded away until opened. */
export function MyFormWords({ words }: { words: FormWords }) {
  if (!words.ready) return null;
  return (
    <details className="wf-words" data-testid="form-words">
      <summary>My form words ({words.words.length})</summary>
      {words.words.length === 0 ? (
        <p className="muted">Press "What does this mean?" next to a label on the form, then save the explanation. It is kept here for the next form.</p>
      ) : (
        <dl>
          {words.words.map((w) => (
            <div key={`${w.lang}\u0000${w.term}`} data-testid="form-word">
              <dt lang={w.lang !== "und" ? w.lang : undefined}>{w.term}</dt>
              <dd>{w.plain}</dd>
            </div>
          ))}
        </dl>
      )}
    </details>
  );
}
