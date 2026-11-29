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

type SaveState = "no" | "busy" | "yes" | "failed";

/** "What does this mean?" for the labels of one form: the explanation of each label asked (by fieldId) and whether it
 *  was saved. Asked from the label row (MeaningAsk), shown under the step's fields (MeaningBody). A new form or reader
 *  language starts empty. */
export function useMeanings(structure: FormStructure | null, readerLang: string, words: FormWords) {
  const [meanings, setMeanings] = useState<Record<string, Meaning>>({});
  const [saved, setSaved] = useState<Record<string, SaveState>>({});
  const key = structure ? `${structure.fingerprint}\u0000${readerLang}` : "";
  useEffect(() => { setMeanings({}); setSaved({}); }, [key]);
  const lang = structure?.lang ?? "und";

  const ask = useCallback(async (field: FieldStructure) => {
    if (!structure) return;
    const id = field.fieldId;
    setMeanings((m) => ({ ...m, [id]: { status: "busy" } }));
    setSaved((s) => ({ ...s, [id]: "no" }));
    let next: Meaning;
    try {
      // The prompt carries the form's structure only (labels, kinds, options), never a value.
      const prompt = await engine.prompts.explainField(structure, id, readerLang);
      const r = await run<unknown>("explainField", prompt, null, { structure, fieldId: id, readerLang });
      const meta: AiMeta = { source: r.source, reason: r.reason, ms: r.ms };
      // The one door for this answer: plain text only, no markup or links, two sentences at most.
      const door = engine.parseExplanation(r.data);
      next = door.kind === "explained"
        ? { status: "done", text: door.text, meta }
        : door.why === "invalid"
          ? { status: "none", why: "1 explanation left out: it was not plain text.", meta, leftOut: true }
          : { status: "none", why: "No explanation came back this time.", meta };
    } catch (e) {
      next = { status: "none", why: aiWords(e) };
    }
    setMeanings((m) => ({ ...m, [id]: next }));
  }, [structure, readerLang]);

  const save = useCallback(async (field: FieldStructure, text: string) => {
    const id = field.fieldId;
    setSaved((s) => ({ ...s, [id]: "busy" }));
    const ok = await words.save(field.label, text, lang);
    setSaved((s) => ({ ...s, [id]: ok ? "yes" : "failed" }));
  }, [words, lang]);

  return { meanings, saved, ask, save, words, lang };
}

export type Meanings = ReturnType<typeof useMeanings>;

/** The 24px "?" at the end of a field's label row: asks what the label means. Gone while the explanation is on its way
 *  or shown; back after a failure, to ask again. */
export function MeaningAsk({ field, m }: { field: FieldStructure; m: Meanings }) {
  const term = glossaryTerm(field.label);
  const cur = m.meanings[field.fieldId];
  if (!term || (cur && cur.status !== "none")) return null;
  return (
    <button type="button" className="wf-ask" onClick={() => void m.ask(field)} data-testid="meaning-ask"
      aria-label={`What does ${term} mean?`} title="What does this mean?">
      <span aria-hidden="true">?</span>
    </button>
  );
}

const SAVE_TITLE = "Saves this label and its explanation to your account. Never your answers.";

/** A label's explanation, under the step's fields at their full width: the label, the plain words with where they were
 *  made, and a quiet Save (what it saves is said on the button's title, and in words once it is saved). */
export function MeaningBody({ field, m, formLang }: { field: FieldStructure; m: Meanings; formLang?: string }) {
  const meaning = m.meanings[field.fieldId];
  const term = glossaryTerm(field.label);
  if (!meaning || !term) return null;
  const saved = m.saved[field.fieldId] ?? "no";
  const already = m.words.words.some((w) => same(w, term, m.lang));
  return (
    <div className="wf-meaning wide" data-testid="meaning" data-field={field.fieldId}>
      {meaning.status === "busy" && <small className="muted" role="status">Explaining "{term}"...</small>}
      {meaning.status === "none" && (
        <small className="muted" role="status" data-testid={meaning.leftOut ? "meaning-left-out" : "meaning-none"}>
          {meaning.why} {meaning.meta && <SourceChip meta={meaning.meta} />}
        </small>
      )}
      {meaning.status === "done" && (
        <div className="notice" role="status">
          <p><strong lang={formLang}>{term}:</strong> <span data-testid="meaning-text">{meaning.text}</span> <SourceChip meta={meaning.meta} /></p>
          {m.words.ready && (
            saved === "yes"
              ? <p className="muted" data-testid="meaning-saved">Saved to your form words: only the label and its meaning, never your answers.</p>
              : already && saved === "no"
                ? <p className="muted" data-testid="meaning-saved">In your form words.</p>
                : (
                  <p>
                    <button type="button" className="btn btn-sm btn-quiet" disabled={saved === "busy"} onClick={() => void m.save(field, meaning.text)}
                      title={SAVE_TITLE} data-testid="meaning-save">Save to my form words</button>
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
        <p className="muted">Press "?" next to a label on the form, then save the explanation. It is kept here for the next form.</p>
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
