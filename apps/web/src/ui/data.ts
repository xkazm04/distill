// Firestore access. The ONLY documents written are the ones in types.ts: UserSettingsDoc, GlossaryDoc, FormGuideDoc.
// None of them has a value field. `assertNoValues` is a second lock behind the rules file.
import { doc, getDoc, setDoc, collection, getDocs } from "firebase/firestore";
import { fingerprint, type FormGuideDoc, type FormStructure, type GlossaryDoc, type UserSettingsDoc, type Wizard } from "@distill/engine";
import { getFirebase, remoteValue } from "../firebase";

export const DEFAULT_SETTINGS: UserSettingsDoc = { readingLevel: "standard", readerLang: "en", recastEnabled: true };
const LOCAL_KEY = "distill.settings.v1";

export function loadLocalSettings(): UserSettingsDoc {
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "{}") as Partial<UserSettingsDoc>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** Throws when a document about to be written carries a `values` key anywhere in its first two levels. */
export function assertNoValues(data: unknown, path = "doc", depth = 0): void {
  if (!data || typeof data !== "object" || depth > 2) return;
  for (const [k, v] of Object.entries(data)) {
    if (k === "values") throw new Error(`Refusing to write a "values" key to Firestore (${path}).`);
    assertNoValues(v, `${path}.${k}`, depth + 1);
  }
}

export async function saveSettings(s: UserSettingsDoc): Promise<void> {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(s)); } catch { /* ignore */ }
  const fb = await getFirebase();
  if (!fb?.uid) return;
  assertNoValues(s, "users");
  await setDoc(doc(fb.db, "users", fb.uid), s);
}

export async function loadRemoteSettings(): Promise<UserSettingsDoc | null> {
  const fb = await getFirebase();
  if (!fb?.uid) return null;
  const snap = await getDoc(doc(fb.db, "users", fb.uid));
  return snap.exists() ? ({ ...DEFAULT_SETTINGS, ...(snap.data() as Partial<UserSettingsDoc>) }) : null;
}

// "My form words": a form's own label (its words, never an answer) and the model's plain explanation of it. Never a
// value, never what the person typed, never page text the person selected (explainTerm stays device-only and unsaved).

/** True when form words can be saved and listed: Firestore is there and someone is signed in (no public build, no
 *  failed anonymous sign-in). Without it the surface hides Save and the list. */
export async function glossaryReady(): Promise<boolean> {
  try {
    const fb = await getFirebase();
    return !!fb?.uid && !!fb.db;
  } catch {
    return false;
  }
}

/** The caps firestore.rules puts on a glossary term. */
export const GLOSSARY_TERM_MAX = 200;
export const GLOSSARY_PLAIN_MAX = 1000;

/** A form label as a glossary term: spaces folded, a trailing colon or asterisk dropped, within the rules' cap. */
export function glossaryTerm(label: string): string {
  return label.replace(/\s+/g, " ").replace(/[\s:*]+$/, "").trim().slice(0, GLOSSARY_TERM_MAX);
}

/**
 * The stable id of a term in a language: sha-256 hex (64 chars, within the rules' 128 cap) of the language and the
 * term in lower case, so "Příjmení" and "příjmení:" on two forms are one entry. It goes through the engine's
 * fingerprint, which hashes with crypto.subtle or the engine's own sha256 where there is none (a plain http page);
 * the engine does not export sha256 itself.
 */
export async function glossaryTermId(term: string, lang: string): Promise<string> {
  return fingerprint(`glossary:${lang}`, [{ fieldId: "term", kind: "text", label: glossaryTerm(term).toLowerCase(), required: false }]);
}

export async function saveGlossaryTerm(termId: string, g: GlossaryDoc): Promise<void> {
  const fb = await getFirebase();
  if (!fb?.uid) return;
  assertNoValues(g, "glossary");
  await setDoc(doc(fb.db, "users", fb.uid, "glossary", termId), g);
}

export async function listGlossary(): Promise<GlossaryDoc[]> {
  const fb = await getFirebase();
  if (!fb?.uid) return [];
  const snap = await getDocs(collection(fb.db, "users", fb.uid, "glossary"));
  return snap.docs.map((d) => d.data() as GlossaryDoc);
}

// Form guides are per person for now (owner, 2026-11-17: "Per-person cache now, shared later"):
// users/{uid}/formGuides/{fingerprint}. Guides saved earlier under the old shared top-level path are ignored, not moved.
const guidePath = (uid: string, fingerprint: string): [string, string, string, string] => ["users", uid, "formGuides", fingerprint];

/** True when a cached guide was built under the active prompt version. A guide with no promptVersion (cached before
 *  the field existed) or another one is a miss: the caller rebuilds it and saveFormGuide overwrites it. */
export function guideIsCurrent(g: Pick<FormGuideDoc, "promptVersion">, activeVersion: string): boolean {
  return typeof g.promptVersion === "string" && g.promptVersion === activeVersion;
}

/** This person's cached wizard for a form, or null (none, or built under another Remote Config prompt_version). The
 *  caller still runs it through `parseWizard`: it is model output. */
export async function getFormGuide(fp: string): Promise<FormGuideDoc | null> {
  const fb = await getFirebase();
  if (!fb?.uid) return null;
  const snap = await getDoc(doc(fb.db, ...guidePath(fb.uid, fp)));
  if (!snap.exists()) return null;
  const g = snap.data() as FormGuideDoc;
  return guideIsCurrent(g, remoteValue(fb, "prompt_version")) ? g : null;
}

export async function saveFormGuide(structure: FormStructure, wizard: Wizard): Promise<void> {
  const fb = await getFirebase();
  if (!fb?.uid) return;
  // Stamped with the Remote Config prompt_version it was built under, so a new prompt version rebuilds it.
  const guide: FormGuideDoc = { structure, wizard, updatedAt: new Date().toISOString(), promptVersion: remoteValue(fb, "prompt_version") };
  assertNoValues(guide, "formGuides");
  await setDoc(doc(fb.db, ...guidePath(fb.uid, structure.fingerprint)), guide);
}
