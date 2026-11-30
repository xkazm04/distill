import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { LocalModelState, AccountRow, AccountStatus, FieldError, FieldStructure, FormErrors, FormGuide, FormStructure, FormValues, GuideQuote, UserSettingsDoc, Wizard, WizardOption, WizardStep } from "@distill/engine";
import { AI_WORDS, aiAvailable, aiWords, run, toAiError, type WorkPlace } from "../ai";
import { isFirebaseConfigured } from "../firebase";
import { getFormGuide, saveFormGuide } from "./data";
import { engine } from "./engine";
import { accentColor } from "./dom";
import { setGuide } from "./guide";
import { labelsKey, normLabel, type GuideStore } from "./guideStore";
import { guideChangedText, guideChip, guideKind, guideLine, guideSource, notFromGuideText, quoteCaption, type GuideLibrary } from "./guides";
import { clearProfile, loadProfile, rememberAnswers } from "./profile";
import { clearPapers, loadPapers, proposePapers, rememberPapers } from "./papers";
import { alreadyIn, languageName, toFormLanguage, translatorState } from "../translator";
import { SourceChip, type AiMeta } from "./chips";
import { WizardSkeleton, WorkStatus } from "./loading";
import { formProblemOf, type FormProblem, type PageHost } from "./host";
import type { LocalModel } from "./useLocalModel";
import { MeaningAsk, MeaningBody, MyFormWords, useFormWords, useMeanings } from "./wayfillWords";

const CHECK_SCHEMA = { type: "object", properties: { ok: { type: "boolean" }, message: { type: "string" } }, required: ["ok", "message"] };

const KIND_FORMAT: Partial<Record<FieldStructure["kind"], string>> = {
  date: "A date",
  email: "An email address, like name@example.com",
  tel: "A phone number",
  number: "A number",
};

/** The format a field expects, in plain words, from what the page itself says: placeholder, pattern, then kind. */
export function basicFormat(f: FieldStructure): string | undefined {
  if (f.placeholder) return f.placeholder;
  const digits = /^(?:\\d|\[0-9\])\{(\d+)(?:,(\d+))?\}$/.exec(f.pattern ?? "");
  if (digits) return digits[2] ? `${digits[1]} to ${digits[2]} digits` : `${digits[1]} digits`;
  return KIND_FORMAT[f.kind];
}

/** Format words that tell the person nothing ("Text", "Number"): the model or a form sometimes fills them in anyway. */
const GENERIC_FORMATS = new Set(["text", "string", "any", "free text", "freetext", "number", "value", "answer", "none", "n/a", "-"]);

/** The step's expected format when it says something: not a generic word, and not the example again. Display only (the
 *  door, parseWizard, keeps the model's words as they are). */
export function usefulFormat(st: Pick<WizardStep, "expectedFormat" | "example">): string | undefined {
  const f = st.expectedFormat?.trim();
  if (!f || GENERIC_FORMATS.has(f.toLowerCase().replace(/\.$/, ""))) return undefined;
  if (st.example && f.toLowerCase() === st.example.trim().toLowerCase()) return undefined;
  return f;
}

/** Format and example as one muted caption: "DD.MM.YYYY, e.g. 01.02.1990", "e.g. 123456/7890", or the format alone. */
export function formatCaption(st: Pick<WizardStep, "expectedFormat" | "example">): string | undefined {
  const f = usefulFormat(st);
  const ex = st.example?.trim();
  if (f && ex) return `${f}, e.g. ${ex}`;
  if (ex) return `e.g. ${ex}`;
  return f;
}

/** A form's own label made fit for a step title: what comes before a required mark ("*") or a trailing colon. The rest
 *  of the label (often how to write the answer, "ve tvaru DD.MM.RRRR") is returned as the hint. */
export function cleanLabel(label: string): { title: string; hint?: string } {
  const star = label.indexOf("*");
  const head = (star >= 0 ? label.slice(0, star) : label).replace(/[\s:]+$/, "").trim();
  const rest = star >= 0 ? label.slice(star + 1).replace(/^[\s*:]+/, "").trim() : "";
  if (!head) return { title: label.trim() };
  return rest ? { title: head, hint: rest } : { title: head };
}

/** Steps with no AI: one per field, titled with the page's own label (cleaned of the required mark). Used when no
 *  model can build a wizard; the screen says why. */
export function basicWizard(s: FormStructure, readerLang: string): Wizard {
  return {
    fingerprint: s.fingerprint,
    readerLang,
    steps: s.fields.map((f): WizardStep => {
      const { title, hint } = cleanLabel(f.label);
      const format = basicFormat(f) ?? hint;
      return {
        stepId: f.fieldId,
        fieldIds: [f.fieldId],
        question: title,
        explanation: "",
        ...(f.placeholder ? { example: f.placeholder } : {}),
        ...(format ? { expectedFormat: format } : {}),
      };
    }),
  };
}

/** Where steps came from when no library guide covers them: a model (and where it ran), this person's saved guide,
 *  or the form's own labels. */
type PathOrigin = { kind: "ai"; meta: AiMeta; droppedOptions?: number } | { kind: "cache" }
  | { kind: "basic"; why: string; /** The AI was asked and failed in a way trying again can help (busy, a passing error). */ retry?: boolean };

/** A guide from the library. Not an AI result: it has no AiMeta and never shows a device or cloud chip. When the form
 *  changed since the guide was written, `rest` says where the steps for the new or changed fields came from. */
interface GuideOrigin {
  kind: "guide";
  guide: FormGuide;
  /** Fields of the form on screen that are new or changed since the guide (0 for an exact match). */
  changed: number;
  quotes: Record<string, GuideQuote>;
  notes: string[];
  /** The ids of the steps that came from the guide. */
  fromGuide: string[];
  rest: PathOrigin | null;
}

type Origin = PathOrigin | GuideOrigin;

/** The chip that says where the steps came from, when no AI ran for them. */
export function originChip(o: Extract<Origin, { kind: "cache" | "basic" }>): { text: string; title: string } {
  return o.kind === "cache"
    ? { text: "Saved guide (no AI used)", title: "Steps saved earlier for this same form. No AI ran now." }
    : { text: "No AI used", title: `${o.why} These steps use the form's own labels.` };
}

function modelNote(state: LocalModel["state"]): string {
  switch (state) {
    case "downloadable": return "Suggestions and checks of your answers need the model on this device. Download it, or type your answers.";
    case "downloading": return "The model on this device is still downloading. Suggestions will work when it is ready.";
    case "checking": return "Checking whether suggestions can run on this device.";
    default: return AI_WORDS["device-only"];
  }
}

/** Why "Put into <form language>" cannot run yet, in plain words like modelNote; null when it can. Translating runs
 *  only on this device (Chrome's built-in translator), so with none the answer is never sent anywhere instead. */
export function translatorNote(state: LocalModelState | "checking", formLang: string): string | null {
  const lang = languageName(formLang);
  switch (state) {
    case "available": return null;
    case "checking": return null;
    case "downloadable": return `Putting answers into ${lang} needs a language pack on this device. It downloads once when you press the button.`;
    case "downloading": return `The ${lang} language pack is still downloading on this device. Putting answers into ${lang} will work when it is ready.`;
    default: return `Putting answers into ${lang} needs the translator built into Chrome on a computer, and there is none here. Your answers are not sent anywhere to translate them.`;
  }
}

/** Why a page's error message is shown without an explanation: explaining it runs only on this device (the message can
 *  repeat what the person typed), and the model there is not ready. */
export function errorNote(state: LocalModel["state"]): string {
  switch (state) {
    case "downloadable": return "Explaining this message needs the model on this device. Download it from the menu.";
    case "downloading": return "The model on this device is still downloading. The explanation will show when it is ready.";
    case "checking": return "Checking whether this message can be explained on this device.";
    default: return "Explaining this message needs the model on this device, and there is none here. This is the form's own message, as written.";
  }
}

const NO_ERRORS: FormErrors = { fields: {}, form: [] };

/** The key of one explanation: the reader's language, the field ("" for the form as a whole) and the message. */
const errorKey = (lang: string, fieldId: string, text: string): string => `${lang}\u0000${fieldId}\u0000${text}`;

/** "Put into <form language>" for one field: running; the translation and its back-translation for the text it was
 *  asked about (made on this device only); or the plain words for why it did not run. Screen only, never stored. */
type Translated =
  | { status: "busy"; text: string; progress?: number }
  | { status: "done"; text: string; translated: string; back: string; meta: AiMeta }
  | { status: "failed"; text: string; reason: string };

/** An explanation of a page's error, the text so far while it streams in, or the plain words for why there is none. */
type Explained = { text: string; meta: AiMeta } | { failed: string } | { growing: string };

/** One error the page shows: its own words (in the page's language), then the explanation in the reader's language
 *  with where it ran, or the sentence that says why there is none. Screen only: never stored, never sent. */
function PageError({ text, lang, explained, note, testId, fieldId }: {
  text: string; lang?: string; explained?: Explained; note: string; testId: string; fieldId?: string;
}) {
  return (
    <div className="wf-error" data-testid={testId} data-field={fieldId}>
      <p className="wf-error-orig">
        <strong>The form says:</strong> <span lang={lang} data-testid="error-original">{text}</span>
      </p>
      {explained && "text" in explained ? (
        <p data-testid="error-explained">{explained.text} <SourceChip meta={explained.meta} /></p>
      ) : explained && "growing" in explained ? (
        // Streamed in on this device: plain text as it grows; the finished answer replaces it with where it ran.
        <p className="muted" aria-busy="true" data-testid="error-growing">{explained.growing}</p>
      ) : (
        <p className="muted" data-testid="error-note">{explained && "failed" in explained ? explained.failed : note}</p>
      )}
    </div>
  );
}

interface Props {
  host: PageHost;
  settings: UserSettingsDoc;
  model: LocalModel;
  onShowOriginal: () => void;
  /** Told how many steps the guide has once it is built (0 when the page has no form): the sidebar's count. */
  onSteps?: (n: number) => void;
  /** Told the fields of the step on screen on every step change (empty when no step is on screen). */
  onStep?: (fieldIds: string[]) => void;
  /** Device-only storage for the guide's place and answers (sessionStorage on the web, chrome.storage.session in the
   *  extension). Without it the guide starts at step 1 every time it is built. */
  guideStore?: GuideStore;
  /** Bumped when the page was loaded again (a reload or a navigation): the guide is built again and restored. */
  reloadKey?: number;
  /** Bumped when the page changed in place: the guide keeps its place while the form is still the same one. */
  changeKey?: number;
  /** The guide library (guides/README.md), matched on this device. A matching guide comes before everything else:
   *  this person's saved guide, the model and the form's own labels. Without it, no library guide is used. */
  guides?: GuideLibrary;
}

/** Field kinds whose answer can sensibly move to the next page of a form. Ticks and choices are never carried. */
const CARRY_KINDS = new Set<FieldStructure["kind"]>(["text", "textarea", "email", "tel", "number", "date", "select"]);

/** The answers worth keeping by label for the next page of this form: typed answers to text-like fields. */
export function answersByLabel(fields: readonly FieldStructure[], values: FormValues): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of fields) {
    const v = (values[f.fieldId] ?? "").trim();
    const key = normLabel(f.label);
    if (v && key && CARRY_KINDS.has(f.kind)) out[key] = v;
  }
  return out;
}

/**
 * Answers from an earlier page of the same site for the fields of this form that have the same label and are still
 * empty. A select takes the answer only when it is one of its options.
 */
export function carryOver(fields: readonly FieldStructure[], byLabel: Record<string, string>, present: FormValues): FormValues {
  const out: FormValues = {};
  for (const f of fields) {
    if (!CARRY_KINDS.has(f.kind) || (present[f.fieldId] ?? "").trim()) continue;
    const v = byLabel[normLabel(f.label)];
    if (!v) continue;
    if (f.kind === "select" && !f.options?.some((o) => o.value === v)) continue;
    out[f.fieldId] = v;
  }
  return out;
}

const nonEmpty = (v: FormValues): FormValues => Object.fromEntries(Object.entries(v).filter(([, x]) => x.trim() !== ""));

/** Why Next could not write a step's answers into the original form. */
export interface WriteProblem {
  fieldIds: string[];
  /** The page itself could not be reached (the tab moved on or closed), so nothing was written. */
  unreachable: boolean;
  /** The host's own reason per field, when it gave one (an answer too long for its place on a print-only PDF). */
  reasons?: Record<string, string>;
}

/** The words for a WriteProblem, naming each field by the label the page gives it. */
export function writeProblemText(p: WriteProblem, labelOf: (id: string) => string): string {
  const one = p.fieldIds.length === 1;
  const names = p.fieldIds.map((id) => `"${labelOf(id)}"`).join(", ");
  // The host said why: each field with its own reason.
  if (!p.unreachable && p.reasons && p.fieldIds.every((id) => p.reasons?.[id])) {
    return p.fieldIds.map((id) => `Could not fill in "${labelOf(id)}": ${p.reasons?.[id]}`).join(" ");
  }
  return p.unreachable
    ? `The original page could not be reached, so ${names} ${one ? "was" : "were"} not filled in. Please type ${one ? "it" : "them"} in the original form yourself.`
    : `Could not fill in ${names} on the original form: the page did not take ${one ? "the answer" : "these answers"}, or Distill could not confirm it did. Please fill ${one ? "it" : "them"} in there yourself.`;
}

/** Why there is no guide: the page has no fillable field, the page could not be read at all, or the host said exactly
 *  why (a PDF that is a scan, an XFA form, a protected or signed file). */
type NoForm = "none" | "unreadable" | "problem";

/** True when `v` answers the field: some text, a choice, a tick ("false" is a single box left unticked). */
const hasAnswer = (f: FieldStructure, v: string | undefined): boolean => engine.hasAnswer(f, v);

/** A step is answered when every field it asks for (a file is chosen in the original) holds an answer written or
 *  confirmed on the page, or is optional and left empty; and at least one does. */
export function stepAnswered(st: WizardStep, fields: Map<string, FieldStructure>, filled: readonly string[], values: FormValues): boolean {
  const own = st.fieldIds.map((id) => fields.get(id)).filter((f): f is FieldStructure => !!f && f.kind !== "file");
  return own.some((f) => filled.includes(f.fieldId)) && own.every((f) => filled.includes(f.fieldId) || (!f.required && !hasAnswer(f, values[f.fieldId])));
}

/** The finish account's status of a field, in plain words. */
export const ACCOUNT_WORDS: Record<AccountStatus, string> = {
  ok: "In the form",
  changed: "Changed on the form since you answered",
  "required-empty": "Required, and still empty",
  "skipped-optional": "Left empty (not required)",
  "page-error": "The form shows an error",
  unconfirmed: "Could not confirm",
};

/** The finish, re-read from the page once: reading it, the read failed, or one row per field. Screen only. */
type Finish = { status: "reading" } | { status: "failed" } | { status: "done"; rows: AccountRow[]; held: FormValues };

/** The sentence that asks once before the person leaves with required answers empty or errors on the form. */
export function finishAsk(rows: readonly AccountRow[]): string | null {
  const empty = rows.filter((r) => r.status === "required-empty").length;
  const errs = rows.filter((r) => r.status === "page-error").length;
  if (!empty && !errs) return null;
  const parts = [
    empty ? `${empty} required ${empty === 1 ? "answer is" : "answers are"} still empty` : "",
    errs ? `the form shows ${errs === 1 ? "an error" : `${errs} errors`}` : "",
  ].filter(Boolean).join(", and ");
  return `${parts[0]?.toUpperCase()}${parts.slice(1)}. The office may send the form back. Go to ${empty + errs === 1 ? "that step" : "those steps"} from the list, or continue anyway.`;
}

/** A checkbox field with more than one box: one tick per option, answered with a comma list of option values. */
const isTickGroup = (f: FieldStructure): boolean => f.kind === "checkbox" && (f.options?.length ?? 0) > 1;

/** The option values a tick group's answer names, in the form's order. The answer may name an option by its value or by
 *  its label (a carried or suggested answer), as the write path accepts both. */
export function tickedValues(f: FieldStructure, value: string): string[] {
  const named = value.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  return (f.options ?? []).filter((o) => named.includes(o.value.toLowerCase()) || named.includes(o.label.trim().toLowerCase())).map((o) => o.value);
}

/** The answer to a step as the person sees it on the stepper: option labels (every ticked one for a tick group), "Yes"
 *  for a ticked box. Screen only. */
export function shownAnswer(ids: string[], fields: Map<string, FieldStructure>, values: FormValues, labels: readonly WizardOption[] = []): string {
  /** An option in the reader's language when the step has it (the door checked it names a real option), else as written. */
  const said = (id: string, o: { value: string; label: string }): string => labels.find((l) => l.fieldId === id && l.value === o.value)?.label ?? o.label;
  return ids.map((id) => {
    const v = (values[id] ?? "").trim();
    const f = fields.get(id);
    if (!v || !f) return "";
    if (isTickGroup(f)) {
      const on = tickedValues(f, v);
      return (f.options ?? []).filter((o) => on.includes(o.value)).map((o) => said(id, o)).join(", ");
    }
    if (f.kind === "checkbox") return v === "false" ? "" : "Yes";
    const o = f.options?.find((x) => x.value === v);
    return o ? said(id, o) : v;
  }).filter(Boolean).join(", ");
}

/** fieldId -> option value -> the option in the reader's language, for one step. */
function optionLabels(step: WizardStep | undefined, fieldId: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const o of step?.options ?? []) if (o.fieldId === fieldId) out[o.value] = o.label;
  return out;
}

/** Steps from the normal path (the model, else the form's own labels) for a structure: the whole form, or only the
 *  fields a library guide does not cover. `cache` also tries this person's saved guide first (whole forms only). */
async function pathWizard(s: FormStructure, readerLang: string, cache: boolean, onPlace?: (p: WorkPlace) => void): Promise<{ wizard: Wizard; origin: PathOrigin }> {
  let failure: unknown = null;
  try {
    const cached = cache && isFirebaseConfigured() ? await getFormGuide(s.fingerprint).catch(() => null) : null;
    if (cached) {
      // The saved guide is earlier model output (and may be shared later), so it passes the same door as a fresh answer.
      const parsed = await engine.parseWizard(cached.wizard, s, readerLang);
      if (parsed.steps.length) return { wizard: parsed, origin: { kind: "cache" } };
    }
    if (aiAvailable()) {
      const prompt = await engine.prompts.buildWizard(s, readerLang);
      const r = await run<unknown>("buildWizard", prompt, engine.schemas.wizard, { structure: s, readerLang }, { onPlace });
      // The door counts the option labels it could not keep; the count is shown with the steps.
      const { wizard: parsed, droppedOptions } = engine.readWizard(r.data, s, readerLang);
      if (parsed.steps.length) {
        if (cache) void saveFormGuide(s, parsed).catch(() => undefined); // structure + wizard only, never values
        return { wizard: parsed, origin: { kind: "ai", meta: { source: r.source, reason: r.reason, ms: r.ms }, ...(droppedOptions ? { droppedOptions } : {}) } };
      }
    }
  } catch (e) {
    failure = e; // fall through to the basic steps; run() already turned it into plain words
  }
  const why = failure !== null ? aiWords(failure) : aiAvailable() ? "The AI could not build the steps this time." : "AI is off.";
  const retry = failure !== null ? toAiError(failure).retry : aiAvailable();
  return { wizard: basicWizard(s, readerLang), origin: { kind: "basic", why, ...(retry ? { retry } : {}) } };
}

/** The library guide for this form in the reader's language, with the normal path's steps for any field it does not
 *  cover; null when no usable guide matches. */
async function libraryWizard(s: FormStructure, readerLang: string, guides: GuideLibrary, onPlace?: (p: WorkPlace) => void): Promise<{ wizard: Wizard; origin: GuideOrigin } | null> {
  const lib = await guides.load();
  const m = engine.matchGuide(s, lib, { drafts: guides.drafts });
  const g = m ? engine.guideWizard(m, s, readerLang) : null;
  if (!m || !g || !g.wizard.steps.length) return null;
  let wizard = g.wizard;
  let rest: PathOrigin | null = null;
  if (g.rest.length) {
    const other = await pathWizard(engine.narrowStructure(s, g.rest), readerLang, false, onPlace);
    wizard = engine.mergeWizards(s, g.wizard, other.wizard).wizard;
    rest = other.origin;
  }
  return {
    wizard,
    origin: { kind: "guide", guide: m.guide, changed: g.rest.length, quotes: g.quotes, notes: g.notes, fromGuide: g.wizard.steps.map((st) => st.stepId), rest },
  };
}

/** The chip for steps the normal path made: where the model ran, or why no AI was used. */
function PathChip({ origin }: { origin: PathOrigin }) {
  if (origin.kind === "ai") return <SourceChip meta={origin.meta} />;
  const c = originChip(origin);
  return <span className={origin.kind === "basic" ? "chip chip-basic" : "chip"} title={c.title} data-testid="origin-chip">{c.text}</span>;
}

export function Wayfill({ host, settings, model, onShowOriginal, onSteps, onStep, guideStore, reloadKey = 0, changeKey = 0, guides }: Props) {
  const [phase, setPhase] = useState<"loading" | "noform" | "ready">("loading");
  /** Where the steps are being made, once that is certain (the loading line); the chip says where they were made. */
  const [place, setPlace] = useState<WorkPlace | null>(null);
  const [noForm, setNoForm] = useState<NoForm>("none");
  const [formProblem, setFormProblem] = useState<FormProblem | null>(null);
  /** The host's note for this form, shown above every step (a print-only PDF: Distill found the places itself). */
  const [formNote, setFormNote] = useState<FormProblem | null>(null);
  /** The filled copy is being saved, was saved, or could not be (host.saveCopy: a PDF). */
  const [saving, setSaving] = useState<"idle" | "busy" | "saved" | "failed">("idle");
  const [structure, setStructure] = useState<FormStructure | null>(null);
  const [wizard, setWizard] = useState<Wizard | null>(null);
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [idx, setIdx] = useState(0);
  const [values, setValues] = useState<FormValues>({});
  const [filled, setFilled] = useState<string[]>([]);
  const [problem, setProblem] = useState<WriteProblem | null>(null);
  const [remember, setRemember] = useState(false);
  const [profile, setProfile] = useState<FormValues>(() => loadProfile());
  const [aid, setAid] = useState<Record<string, { text: string; meta: AiMeta }>>({});
  /** fieldId -> a suggestion's text so far while it streams in on this device (screen only, replaced by the answer). */
  const [growing, setGrowing] = useState<Record<string, string>>({});
  /** The suggestions running now, so a late streamed piece never shows after the answer. */
  const suggesting = useRef(new Set<string>());
  /** "My form words": labels and their explanations this person saved (hidden without Firestore and a signed-in uid). */
  const formWords = useFormWords();
  /** "What does this mean?" per field label: asked from the label row, explained under the step's fields. */
  const meanings = useMeanings(structure, settings.readerLang, formWords);
  /** fieldId -> the answer carried over from the previous page of this form (noted on screen until it is changed). */
  const [carried, setCarried] = useState<FormValues>({});
  /** fieldId -> the answer proposed from the saved papers (noted on screen until it is changed). */
  const [papered, setPapered] = useState<FormValues>({});
  /** How many facts the saved papers hold (device only), for the delete control. */
  const [paperCount, setPaperCount] = useState(() => Object.keys(loadPapers()).length);
  /** fieldId -> the one sentence that says the answer is in letters this form does not take (checkScript). */
  const [scriptProblems, setScriptProblems] = useState<Record<string, string>>({});
  /** The on-device translator's state for reader language -> form language ("checking" until it is known). */
  const [trState, setTrState] = useState<LocalModelState | "checking">("checking");
  /** fieldId -> "Put into <form language>": running, its result for the text it was asked about, or why it did not run. */
  const [tr, setTr] = useState<Record<string, Translated>>({});
  /** fieldId -> whether the on-device language detector says the typed text already reads as the form's language. */
  const [already, setAlready] = useState<Record<string, { text: string; same: boolean | null }>>({});
  /** The guide picked up where it was before a reload. */
  const [restored, setRestored] = useState(false);
  /** The form on the page is no longer the one this guide was built for. */
  const [changed, setChanged] = useState(false);
  const [forgotten, setForgotten] = useState(false);
  /** Bumped by "Start again" (and by a change while there is nothing to keep) to build the guide afresh. */
  const [nonce, setNonce] = useState(0);
  /** The errors the page shows now (values class: on screen only, never stored, saved or sent). */
  const [errors, setErrors] = useState<FormErrors>(NO_ERRORS);
  /** errorKey -> its explanation, made on this device only. Screen only, like `errors`. */
  const [explained, setExplained] = useState<Record<string, Explained>>({});
  /** fieldId -> a value the page held when its step was entered that the wizard did not write (typed in the original,
   *  set by the page, accepted from the agent). It became the answer and is noted as "already on the form". */
  const [onForm, setOnForm] = useState<FormValues>({});
  /** Fields whose answer the person changed in the wizard and that were not written yet. Only these may be emptied on
   *  the page: an empty answer the person did not make is never written, so Next never erases what it did not change. */
  const pending = useRef(new Set<string>());
  /** What the page held for the step on screen when it was entered (read once on entry). */
  const entry = useRef<{ stepId: string; held: FormValues } | null>(null);
  /** Bumped to read the step on screen from the page again (after "Forget my answers"). */
  const [entryNonce, setEntryNonce] = useState(0);
  /** The finish account, re-read from the page when the last step is passed (values class: screen only). */
  const [finish, setFinish] = useState<Finish | null>(null);
  /** The finish action the person was asked about once (required answers empty, errors on the form). */
  const [askedOnce, setAskedOnce] = useState<"show" | "save" | null>(null);

  useEffect(() => {
    let live = true;
    setPhase("loading");
    setPlace(null);
    const onPlace = (p: WorkPlace) => { if (live) setPlace(p); };
    (async () => {
      let s: FormStructure;
      try {
        s = await host.getForm(0);
      } catch (e) {
        if (!live) return;
        const problem = formProblemOf(e);
        if (!problem) console.warn("[distill] no form:", e);
        setFormProblem(problem);
        setNoForm(problem ? "problem" : "unreadable");
        setPhase("noform");
        return;
      }
      const note = host.formNote ? await host.formNote().catch(() => null) : null;
      if (live) setFormNote(note);
      // A page with no fillable field has nothing to guide: say so before any AI call, never an empty wizard.
      if (s.fields.length === 0) {
        if (!live) return;
        setNoForm("none");
        setPhase("noform");
        return;
      }
      const present = await host.readValues(s).catch(() => ({}) as FormValues);
      // Precedence: a guide from the library (checked by a person), then this person's saved guide, then the model,
      // then the form's own labels. The library is matched here, on this device.
      const fromLibrary = guides ? await libraryWizard(s, settings.readerLang, guides, onPlace).catch((e: unknown) => { console.warn("[distill] guide library:", e); return null; }) : null;
      const built = fromLibrary ?? (await pathWizard(s, settings.readerLang, true, onPlace));
      const w: Wizard = built.wizard;
      const o: Origin = built.origin;
      // The place and answers kept for this same form (a reload); else answers carried over by label from the previous
      // page of this site's form. Both come from this device's own storage only.
      const kept = guideStore ? await guideStore.load(s.fingerprint).catch(() => null) : null;
      let carry: FormValues = {};
      if (guideStore && !kept) {
        const byLabel = await guideStore.load(labelsKey(s.url)).catch(() => null);
        if (byLabel) carry = carryOver(s.fields, byLabel.answers, present);
      }
      // The saved papers (device only, no model) propose identity facts for the fields still empty, as carry-over does.
      const fromPapers: FormValues = kept ? {} : proposePapers(s, { ...present, ...carry });
      if (!live) return;
      const at = kept ? Math.min(kept.stepIndex, w.steps.length) : 0;
      // After a reload the page's fields are empty again: the answers of the steps already passed (the person pressed
      // Next for them) go back into the form, never over something the page holds now.
      const refilled: string[] = [];
      if (kept && at > 0) {
        const passed = new Set(w.steps.slice(0, at).flatMap((st) => st.fieldIds));
        const again: FormValues = {};
        for (const f of s.fields) {
          const v = kept.answers[f.fieldId] ?? "";
          if (!passed.has(f.fieldId) || f.kind === "file" || !v.trim() || v === "false") continue;
          const now = present[f.fieldId] ?? "";
          if (now === v) refilled.push(f.fieldId);
          else if (!now.trim()) again[f.fieldId] = v;
        }
        if (Object.keys(again).length) {
          const r = await host.writeValues(s, again).catch(() => null);
          if (r) refilled.push(...r.written);
        }
        if (!live) return;
        if (refilled.length) await host.highlight(refilled, accentColor()).catch(() => undefined);
        if (!live) return;
      }
      pending.current = new Set(); entry.current = null;
      setStructure(s); setWizard(w); setOrigin(o); setFilled(refilled); setProblem(null); setOnForm({});
      setValues(kept ? { ...present, ...nonEmpty(kept.answers) } : { ...present, ...carry, ...fromPapers });
      setIdx(at);
      setCarried(carry);
      setPapered(fromPapers);
      setScriptProblems({}); setTr({});
      setRestored(!!kept && (kept.stepIndex > 0 || Object.keys(nonEmpty(kept.answers)).length > 0));
      setChanged(false); setForgotten(false);
      setPhase("ready");
    })();
    return () => { live = false; };
    // The shell's guideStore is fixed for its life; a new store object must not rebuild the guide.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host, settings.readerLang, reloadKey, nonce]);

  /** Reads the errors the page shows now for this form. Device-only; a host that cannot read them shows none. */
  const readErrors = useCallback(async (s: FormStructure): Promise<void> => {
    if (!host.readErrors) return;
    const e = await host.readErrors(s).catch(() => null);
    // Only a well-formed answer counts (an older content script may answer something else).
    if (e && typeof e.fields === "object" && e.fields && Array.isArray(e.form)) setErrors(e);
  }, [host]);

  // Once the guide is built (a reload may bring the page back with its errors), the page's errors are read.
  useEffect(() => {
    if (phase === "ready" && structure) void readErrors(structure);
    else setErrors(NO_ERRORS);
  }, [phase, structure, readErrors]);

  // The page changed in place: the same form keeps the guide's place (and its errors are read again: a failed submit
  // shows them this way); another form (or none) offers to start again.
  const now = useRef({ phase, structure });
  now.current = { phase, structure };
  const seenChange = useRef(changeKey);
  useEffect(() => {
    if (seenChange.current === changeKey) return;
    seenChange.current = changeKey;
    const { phase: ph, structure: cur } = now.current;
    if (ph !== "ready" || !cur) { setNonce((n) => n + 1); return; } // nothing to keep: just read it again
    let on = true;
    host.getForm(0).then(
      (s) => {
        if (!on) return;
        const other = s.fingerprint !== cur.fingerprint || s.fields.length === 0;
        setChanged(other);
        if (!other) void readErrors(cur);
      },
      () => { if (on) setChanged(true); },
    );
    return () => { on = false; };
  }, [changeKey, host, readErrors]);

  // Each error the page shows is explained once, on this device only (explainError is values class: route() pins it
  // there and run() refuses it without a local model). With no model ready, the message is shown as written.
  const localReady = model.state === "available";
  const readerLang = settings.readerLang;
  const asked = useRef(new Set<string>());
  useEffect(() => {
    if (!structure || !localReady) return;
    const wanted: { key: string; fieldId?: string; text: string }[] = [
      ...Object.entries(errors.fields)
        .filter(([fieldId]) => structure.fields.some((f) => f.fieldId === fieldId))
        .map(([fieldId, e]) => ({ key: errorKey(readerLang, fieldId, e.text), fieldId, text: e.text })),
      ...errors.form.map((text) => ({ key: errorKey(readerLang, "", text), text })),
    ];
    for (const w of wanted) {
      if (asked.current.has(w.key)) continue;
      asked.current.add(w.key);
      void (async () => {
        try {
          const prompt = await engine.prompts.explainError(structure, w.fieldId, w.text, readerLang);
          // Streamed: the text so far shows as it grows, until the finished answer (or a failure) replaces it.
          const onText = (soFar: string) => setExplained((x) => {
            const cur = x[w.key];
            return cur && !("growing" in cur) ? x : { ...x, [w.key]: { growing: soFar } };
          });
          const r = await run<string>("explainError", prompt, null, { structure, fieldId: w.fieldId, value: w.text }, { onText });
          const text = String(r.data).trim();
          setExplained((x) => ({ ...x, [w.key]: text ? { text, meta: { source: r.source, reason: r.reason, ms: r.ms } } : { failed: "The explanation came back empty. This is the form's own message, as written." } }));
        } catch (e) {
          setExplained((x) => ({ ...x, [w.key]: { failed: aiWords(e) } }));
        }
      })();
    }
  }, [errors, structure, localReady, readerLang]);

  // Every step change (and every answer) is kept on this device, so a reload picks up here.
  useEffect(() => {
    if (phase !== "ready" || !structure || !guideStore) return;
    void guideStore.save(structure.fingerprint, { stepIndex: idx, answers: values }).catch(() => undefined);
  }, [phase, structure, idx, values, guideStore]);
  // On every step change, the answers by label, for the next page of this site's form.
  const valuesRef = useRef(values);
  valuesRef.current = values;
  useEffect(() => {
    if (phase !== "ready" || !structure || !guideStore) return;
    const mine = answersByLabel(structure.fields, valuesRef.current);
    if (!Object.keys(mine).length) return;
    const key = labelsKey(structure.url);
    void guideStore.load(key)
      .then((kept) => guideStore.save(key, { stepIndex: 0, answers: { ...(kept?.answers ?? {}), ...mine } }))
      .catch(() => undefined);
  }, [phase, structure, idx, guideStore]);

  const steps = wizard?.steps ?? [];
  const step = steps[idx];
  // The parent's callbacks are read through refs, so a new callback identity never re-runs these effects.
  const report = useRef({ onSteps, onStep });
  report.current = { onSteps, onStep };
  useEffect(() => {
    if (phase === "noform") report.current.onSteps?.(0);
    else if (phase === "ready" && wizard) report.current.onSteps?.(wizard.steps.length);
  }, [phase, wizard]);
  const stepKey = phase === "ready" && step ? step.fieldIds.join("\u0000") : "";
  useEffect(() => { report.current.onStep?.(stepKey ? stepKey.split("\u0000") : []); }, [stepKey]);
  useEffect(() => {
    if (!structure || !wizard) return;
    setGuide({
      structure,
      wizard,
      advance: () => { const n = Math.min(idx + 1, wizard.steps.length - 1); setIdx(n); return wizard.steps[n] ?? null; },
    });
    return () => setGuide(null);
  }, [structure, wizard, idx]);
  const fields = useMemo(() => {
    const map = new Map<string, FieldStructure>();
    structure?.fields.forEach((f) => map.set(f.fieldId, f));
    return map;
  }, [structure]);

  // On entering a step, its fields are read from the page once. A value the page holds that differs from the answer
  // (typed in the original, set by a page script, an agent's answer the person accepted) becomes the answer, noted as
  // "already on the form", unless the person changed that answer in the wizard and it was not written yet.
  useEffect(() => {
    const st = wizard?.steps[idx];
    entry.current = null;
    if (phase !== "ready" || !structure || !st) return;
    let on = true;
    host.readValues(structure).then((held) => {
      if (!on || !held || typeof held !== "object") return;
      entry.current = { stepId: st.stepId, held };
      const adopt: FormValues = {};
      for (const id of st.fieldIds) {
        const f = structure.fields.find((x) => x.fieldId === id);
        const now = held[id] ?? "";
        if (!f || f.kind === "file" || pending.current.has(id) || !hasAnswer(f, now)) continue;
        if (!engine.sameAnswer(f, valuesRef.current[id] ?? "", now)) adopt[id] = now;
      }
      if (!Object.keys(adopt).length) return;
      setValues((x) => ({ ...x, ...adopt }));
      setOnForm((x) => ({ ...x, ...adopt }));
    }, () => undefined); // the page could not be read: the answers stay as they are, and Next says if it is gone
    return () => { on = false; };
  }, [phase, structure, wizard, idx, entryNonce, host]);

  // "Put into <form language>": the on-device translator's state for this pair, asked once per pair. Only a form in
  // another language than the reader's can need it.
  const trPair = phase === "ready" && structure && structure.lang !== "und" && structure.lang.split("-")[0] !== readerLang.split("-")[0] ? `${readerLang}>${structure.lang}` : "";
  useEffect(() => {
    if (!trPair) return;
    let on = true;
    const [from, to] = trPair.split(">") as [string, string];
    setTrState("checking");
    void translatorState(from, to).then((st) => { if (on) setTrState(st); });
    return () => { on = false; };
  }, [trPair]);

  // The offer is skipped for an answer the on-device language detector says already reads as the form's language.
  useEffect(() => {
    const st = wizard?.steps[idx];
    if (!trPair || !structure || !st) return;
    for (const id of st.fieldIds) {
      const f = structure.fields.find((x) => x.fieldId === id);
      const text = (values[id] ?? "").trim();
      if (!f || !text || !engine.canOfferTranslation(f, structure.lang, readerLang, st.expectedFormat) || already[id]?.text === text) continue;
      void alreadyIn(text, structure.lang).then((same) => setAlready((x) => ({ ...x, [id]: { text, same } })));
    }
  }, [trPair, structure, wizard, idx, values, readerLang, already]);

  // Past the last step, the page is read once more, values and errors, and every field is accounted for against the
  // answers the wizard wrote or confirmed (account(), the write path's rule). No AI runs here.
  const filledRef = useRef(filled);
  filledRef.current = filled;
  const atEnd = phase === "ready" && !!structure && !!wizard && idx >= wizard.steps.length;
  useEffect(() => {
    setAskedOnce(null);
    if (!atEnd || !structure || !wizard) { setFinish(null); return; }
    let on = true;
    setFinish({ status: "reading" });
    void (async () => {
      const confirms = host.readsBack ? await host.readsBack().catch(() => true) : true;
      const held = await host.readValues(structure).catch(() => null);
      const e = host.readErrors ? await host.readErrors(structure).catch(() => null) : null;
      const errs = e && typeof e.fields === "object" && e.fields && Array.isArray(e.form) ? e : NO_ERRORS;
      if (!on) return;
      if (!held || typeof held !== "object") { setFinish({ status: "failed" }); return; }
      if (e === errs) setErrors(errs);
      const answers: FormValues = {};
      for (const id of filledRef.current) answers[id] = valuesRef.current[id] ?? "";
      setFinish({ status: "done", rows: engine.account(structure, wizard, answers, held, errs, { confirms }), held });
    })();
    return () => { on = false; };
  }, [atEnd, structure, wizard, host]);

  if (phase === "loading") {
    return (
      <section aria-labelledby="wf-h" className="wayfill">
        <div className="ws-toolbar">
          <h2 id="wf-h" className="ws-tool-label">Fill</h2>
        </div>
        {/* One status line, right above the shape of what is coming (not in the toolbar's far corner). */}
        <div className="ws-content"><WorkStatus what="Reading the form and making the steps" place={place} /><WizardSkeleton /></div>
      </section>
    );
  }
  if (phase === "noform" || !structure || !wizard) {
    return (
      <div className="ws-content">
        <div className="ws-empty" role="status" data-testid="no-form" data-reason={noForm}>
          {noForm === "problem" && formProblem ? (
            <>
              <h3>{formProblem.title}</h3>
              <p>{formProblem.detail}</p>
            </>
          ) : (
            <>
              <h3>{noForm === "none" ? "There is no form to fill on this page" : "Distill could not read a form on this page"}</h3>
              <p>Open a page with a form to use the step-by-step guide. You can still read this page in the other views.</p>
            </>
          )}
        </div>
      </div>
    );
  }

  const finished = idx >= steps.length;
  const stepFields = (step?.fieldIds ?? []).map((id) => fields.get(id)).filter((f): f is FieldStructure => !!f);
  const missing = stepFields.filter((f) => f.required && f.kind !== "file" && !(values[f.fieldId] ?? "").trim());

  const go = (n: number) => { setProblem(null); setScriptProblems({}); setRestored(false); setIdx(n); };
  /** The stepper is one tab stop (the current step); arrow keys, Home and End move between the steps, Enter opens one. */
  const onStepperKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const all = [...(e.currentTarget.closest("ol")?.querySelectorAll<HTMLButtonElement>("button.wf-stepbtn") ?? [])];
    const at = all.indexOf(e.currentTarget);
    const to = e.key === "ArrowDown" ? at + 1 : e.key === "ArrowUp" ? at - 1 : e.key === "Home" ? 0 : e.key === "End" ? all.length - 1 : -2;
    if (to === -2) return;
    e.preventDefault();
    all[Math.max(0, Math.min(all.length - 1, to))]?.focus();
  };

  /** Writes the step's answers into the original form, and moves on only when every answer was written. Only answers
   *  that differ from what the page holds now are written (sameAnswer, the write path's own rule), so a field the
   *  person did not change is never touched, and a field is emptied only when the person emptied it in the wizard. */
  async function commit(skip: boolean) {
    if (!step || !structure) return;
    if (skip) { go(idx + 1); return; }
    const answers: FormValues = {};
    step.fieldIds.forEach((id) => { answers[id] = values[id] ?? ""; });
    if (remember) setProfile(rememberAnswers(answers));
    const mine: FormValues = {};
    /** Fields the page already holds the answer for: confirmed by the read, nothing to write. */
    const holding: string[] = [];
    /** Fields the page changed while this step was on screen (an agent's answer the person accepted): the page wins. */
    const adopt: FormValues = {};
    let res: { written: string[]; failed: string[]; reasons?: Record<string, string> } = { written: [], failed: [] };
    try {
      const held = await host.readValues(structure);
      const atEntry = entry.current?.stepId === step.stepId ? entry.current.held : null;
      for (const id of step.fieldIds) {
        const f = fields.get(id);
        if (!f || f.kind === "file") continue; // a file is chosen in the original form; the step says so
        let want = answers[id] ?? "";
        const now = held[id] ?? "";
        if (pending.current.has(id) && isTickGroup(f) && atEntry) {
          // The person's ticks and unticks since the step was entered, applied to what the page holds now: a box the
          // page ticked meanwhile, which the person never touched, stays ticked.
          const before = tickedValues(f, atEntry[id] ?? "");
          const mineNow = tickedValues(f, want);
          const kept = new Set(tickedValues(f, now));
          mineNow.filter((v) => !before.includes(v)).forEach((v) => kept.add(v));
          before.filter((v) => !mineNow.includes(v)).forEach((v) => kept.delete(v));
          want = (f.options ?? []).filter((o) => kept.has(o.value)).map((o) => o.value).join(",");
          answers[id] = want;
        }
        if (pending.current.has(id)) {
          if (engine.sameAnswer(f, want, now)) holding.push(id);
          else mine[id] = want;
        } else if (atEntry && (atEntry[id] ?? "") !== now) {
          adopt[id] = now;
        } else if (hasAnswer(f, want) && !engine.sameAnswer(f, want, now)) {
          mine[id] = want;
        } else if (hasAnswer(f, want)) {
          holding.push(id);
        }
      }
      setValues((x) => ({ ...x, ...answers })); // a tick group's answer may now include a box the page ticked
      // An answer in letters this form does not take (Cyrillic into a Czech form) is never written: the step stays, with
      // one sentence beside the field, and nothing of this step reaches the page.
      const wrongScript: Record<string, string> = {};
      for (const [id, v] of Object.entries(mine)) {
        const f = fields.get(id);
        const p = f ? engine.checkScript(f, structure.lang, v, readerLang) : null;
        if (p) wrongScript[id] = p.message;
      }
      setScriptProblems(wrongScript);
      if (Object.keys(wrongScript).length) return;
      if (Object.keys(mine).length) res = await host.writeValues(structure, mine);
    } catch (e) {
      console.warn("[distill] could not write to the page:", e);
      setProblem({ fieldIds: step.fieldIds, unreachable: true }); // the typed answers stay in the step
      return;
    }
    [...res.written, ...holding].forEach((id) => pending.current.delete(id));
    if (remember && res.written.length) {
      // The saved papers keep only what the page read back as written, never the typed answer itself.
      const back = await host.readValues(structure).catch(() => null);
      if (back && typeof back === "object") setPaperCount(Object.keys(rememberPapers(structure, back, res.written)).length);
    }
    if (Object.keys(adopt).length) { setValues((x) => ({ ...x, ...adopt })); setOnForm((x) => ({ ...x, ...adopt })); }
    const has = (id: string, v: string | undefined): boolean => { const f = fields.get(id); return !!f && hasAnswer(f, v ?? ""); };
    const emptied = new Set(res.written.filter((id) => !has(id, mine[id])));
    const confirmed = [...res.written.filter((id) => !emptied.has(id)), ...holding.filter((id) => has(id, answers[id])), ...Object.keys(adopt).filter((id) => has(id, adopt[id]))];
    const nextFilled = [...new Set([...filled.filter((id) => !emptied.has(id)), ...confirmed])];
    setFilled(nextFilled);
    if (res.written.length) setSaving("idle"); // a copy saved before this answer is out of date
    await host.highlight(nextFilled, accentColor()).catch(() => undefined);
    await readErrors(structure); // a page that checks an answer as it is typed says so now
    if (res.failed.length > 0) { setProblem({ fieldIds: res.failed, unreachable: false, ...(res.reasons ? { reasons: res.reasons } : {}) }); return; }
    go(idx + 1);
  }

  const setAidFor = (id: string, text: string, meta: AiMeta) => setAid((a) => ({ ...a, [id]: { text, meta } }));
  const NOT_RUN: AiMeta = { source: "on_device", reason: "Did not run", ms: 0 };

  const stopGrowing = (id: string) => {
    suggesting.current.delete(id);
    setGrowing((g) => { const { [id]: _gone, ...rest } = g; return rest; });
  };

  async function suggest(f: FieldStructure) {
    if (!structure) return;
    const id = f.fieldId;
    suggesting.current.add(id);
    try {
      const prompt = await engine.prompts.suggestValue(structure, id, profile);
      // Streamed: the text so far shows as plain text; the finished answer replaces it (and fills the answer).
      const onText = (soFar: string) => { if (suggesting.current.has(id)) setGrowing((g) => ({ ...g, [id]: soFar })); };
      const r = await run<string>("suggestValue", prompt, null, { structure, fieldId: id }, { onText });
      stopGrowing(id);
      const raw = String(r.data).trim();
      const v = /^none.?$/i.test(raw) ? "" : raw;
      setAidFor(f.fieldId, v ? "Suggested from your saved answers. Please check it." : "No suggestion for this one.", { source: r.source, reason: r.reason, ms: r.ms });
      if (v) { pending.current.add(f.fieldId); setValues((x) => ({ ...x, [f.fieldId]: v })); }
    } catch (e) {
      stopGrowing(id);
      setAidFor(f.fieldId, aiWords(e), NOT_RUN);
    }
  }

  async function check(f: FieldStructure) {
    if (!structure) return;
    try {
      const prompt = await engine.prompts.checkValue(structure, f.fieldId, values[f.fieldId] ?? "");
      const r = await run<{ ok?: boolean; message?: string }>("checkValue", prompt, CHECK_SCHEMA, { value: values[f.fieldId] ?? "" });
      setAidFor(f.fieldId, r.data.message ?? (r.data.ok ? "Looks right." : "Please check this."), { source: r.source, reason: r.reason, ms: r.ms });
    } catch (e) {
      setAidFor(f.fieldId, aiWords(e), NOT_RUN);
    }
  }

  /** Puts the typed answer into the form's language on this device, and back, on the person's click only. Nothing is
   *  written: the person chooses which words go into the answer, and Next writes and proves it as always. */
  async function putInto(f: FieldStructure) {
    if (!structure) return;
    const text = (values[f.fieldId] ?? "").trim();
    if (!text) return;
    setTr((x) => ({ ...x, [f.fieldId]: { status: "busy", text } }));
    const r = await toFormLanguage(text, readerLang, structure.lang, {
      onProgress: (p) => setTr((x) => (x[f.fieldId]?.status === "busy" ? { ...x, [f.fieldId]: { status: "busy", text, progress: p } } : x)),
    });
    setTr((x) => ({
      ...x,
      [f.fieldId]: r.ok
        ? { status: "done", text, translated: r.translated, back: r.back, meta: { source: r.source, reason: r.reason, ms: r.ms } }
        : { status: "failed", text, reason: r.reason },
    }));
    if (!r.ok && r.state !== "available") setTrState(r.state);
  }

  /** The person chose the words in the form's language: they become the answer (written on Next). */
  const chooseTranslation = (f: FieldStructure, words: string) => {
    pending.current.add(f.fieldId);
    setValues((x) => ({ ...x, [f.fieldId]: words }));
    setScriptProblems((x) => { const { [f.fieldId]: _gone, ...rest } = x; return rest; });
    setTr((x) => { const { [f.fieldId]: _gone, ...rest } = x; return rest; });
  };

  /** "Forget my answers": the guide's kept answers for this form and this site go from this device. */
  async function forget() {
    if (!guideStore || !structure) return;
    await Promise.all([guideStore.clear(structure.fingerprint), guideStore.clear(labelsKey(structure.url))]).catch(() => undefined);
    // The answers go; the page keeps what it holds. The step on screen is read again, so it shows what the page holds
    // and the next Next has nothing to change.
    pending.current = new Set();
    setValues({}); setCarried({}); setPapered({}); setOnForm({}); setTr({}); setScriptProblems({}); setRestored(false); setForgotten(true);
    setEntryNonce((n) => n + 1);
  }

  const hasProfile = Object.keys(profile).length > 0;
  const savedCount = Object.keys(profile).length + paperCount;
  const showOriginal = () => { void host.highlight(filled, accentColor()).then(onShowOriginal); };
  /** Saves the filled copy (a PDF) as a new file. The file the person opened is not changed. */
  const saveCopy = host.saveCopy ? async () => {
    setSaving("busy");
    try { await host.saveCopy?.(); setSaving("saved"); } catch (e) { console.warn("[distill] could not save:", e); setSaving("failed"); }
  } : null;
  const saveButton = (primary: boolean, onClick: () => void = () => void saveCopy?.()) => saveCopy && (
    <button type="button" className={primary ? "btn btn-primary" : "btn btn-sm"} disabled={saving === "busy"} onClick={onClick} data-testid="save-copy">
      Save the filled copy
    </button>
  );
  const saveNote = saveCopy && saving !== "idle" && saving !== "busy" && (
    <p className={saving === "failed" ? "notice notice-warn" : "muted wf-saved"} role="status" data-testid="save-note">
      {saving === "saved"
        ? "Saved as a new file on this device. The file you opened is unchanged."
        : "The copy could not be saved. Please try again."}
    </p>
  );

  /** A finish action that asks once (a plain sentence, then "Continue anyway") while a required answer is empty or the
   *  form shows an error. */
  const askFirst = (what: "show" | "save", act: () => void) => () => {
    if (finish?.status === "done" && finishAsk(finish.rows) && askedOnce !== what) { setAskedOnce(what); return; }
    setAskedOnce(null);
    act();
  };
  const answered = steps.filter((st) => stepAnswered(st, fields, filled, values)).length;
  /** The page's own words are in the page's language; the browser's own message is in the browser's. */
  const errLang = (e: FieldError): string | undefined => (e.source !== "native" && structure.lang !== "und" ? structure.lang : undefined);
  const note = errorNote(model.state);
  const fromGuide = origin?.kind === "guide" ? origin : null;
  const chip = fromGuide ? (
    <span className={`chip chip-guide chip-guide-${guideKind(fromGuide.guide)}`} title={guideChip(fromGuide.guide).title} data-testid="guide-chip" data-kind={guideKind(fromGuide.guide)}>
      {guideChip(fromGuide.guide).text}
    </span>
  ) : origin && origin.kind !== "guide" ? <PathChip origin={origin} /> : null;
  const source = fromGuide ? guideSource(fromGuide.guide) : null;
  /** The step on screen is not from the guide (the form changed there since the guide was written). */
  const stepNotFromGuide = !!fromGuide && !!step && !fromGuide.fromGuide.includes(step.stepId);
  const quote = fromGuide && step ? fromGuide.quotes[step.stepId] : undefined;
  /** Option labels the door dropped from the model's steps (the whole wizard, or the steps a guide does not cover). */
  const pathOrigin = fromGuide ? fromGuide.rest : origin;
  const droppedOptions = pathOrigin?.kind === "ai" ? pathOrigin.droppedOptions ?? 0 : 0;
  /** The form's language, to mark its own words on screen; none when it is unknown. */
  const formLang = structure.lang !== "und" ? structure.lang : undefined;

  return (
    <section aria-labelledby="wf-h" className="wayfill">
      <div className="ws-toolbar wf-toolbar">
        {/* The form's name in the reader's language first (a guide carries it), the form's own title muted after it. */}
        <h2 id="wf-h" className="ws-tool-label wf-title" title={fromGuide ? `${fromGuide.guide.formName.en} (${structure.title})` : structure.title || undefined}>
          {fromGuide ? (
            <>{fromGuide.guide.formName.en}{structure.title && <span className="wf-title-orig" lang={formLang}> {structure.title}</span>}</>
          ) : <span lang={structure.title ? formLang : undefined}>{structure.title || "Fill"}</span>}
        </h2>
        <span className="ws-grow" />
        {filled.length > 0 && saveButton(false)}
        {chip}
      </div>

      {formNote && (
        <div className="notice notice-warn" role="note" data-testid="form-note">
          <p><strong>{formNote.title}</strong></p>
          <p>{formNote.detail}</p>
        </div>
      )}
      {fromGuide && source && (
        // One line: the guide, who checked it (or draft / example) and the official instructions. The details open by
        // themselves only when they warn: a draft, or a form that changed since the guide was written.
        <details className={`notice wf-guide wf-guide-${guideKind(fromGuide.guide)}`} data-testid="guide-source" data-kind={guideKind(fromGuide.guide)}
          open={guideKind(fromGuide.guide) === "draft" || fromGuide.changed > 0}>
          {/* The guide's name is the toolbar's title, so the line starts with who checked it (or draft / example). */}
          <summary className="wf-guide-line">
            <span data-testid="guide-line">{guideLine(fromGuide.guide)}</span>
            {source.link && (
              <><span aria-hidden="true"> · </span><a href={fromGuide.guide.instructionsUrl} target="_blank" rel="noopener noreferrer">Official instructions</a></>
            )}
          </summary>
          <p className="muted" lang={fromGuide.guide.formLang}>{fromGuide.guide.formName.cs}</p>
          <p>
            {source.before}
            {source.link && <a href={fromGuide.guide.instructionsUrl} target="_blank" rel="noopener noreferrer" data-testid="guide-instructions">{source.link}</a>}
            {source.after}
            {source.by && <> {source.by}</>}
          </p>
          {fromGuide.changed > 0 && <p data-testid="guide-changed"><strong>{guideChangedText(fromGuide.guide, fromGuide.changed)}</strong></p>}
          {fromGuide.notes.length > 0 && (
            <ul className="wf-guide-notes" data-testid="guide-notes">
              {fromGuide.notes.map((n) => <li key={n}>{n}</li>)}
            </ul>
          )}
        </details>
      )}
      {changed && (
        <div className="notice" role="status" data-testid="form-changed">
          <p>This form changed on the page, so these steps may not fit it any more.</p>
          <div className="nav">
            <button type="button" className="btn btn-sm btn-primary" onClick={() => { setChanged(false); setNonce((n) => n + 1); }}>Start again</button>
          </div>
        </div>
      )}
      {errors.form.length > 0 && !changed && (
        <div className="notice notice-warn" role="status" data-testid="form-errors">
          <p><strong>The form shows {errors.form.length === 1 ? "an error" : "errors"} for the whole form.</strong></p>
          {errors.form.map((text) => (
            <PageError key={text} text={text} lang={structure.lang !== "und" ? structure.lang : undefined}
              explained={explained[errorKey(readerLang, "", text)]} note={note} testId="form-error" />
          ))}
        </div>
      )}
      {saveNote}
      {droppedOptions > 0 && (
        <p className="muted wf-saved" role="note" data-testid="options-dropped">
          {droppedOptions} {droppedOptions === 1 ? "choice" : "choices"} in your language could not be used, so {droppedOptions === 1 ? "it shows" : "they show"} as the form writes {droppedOptions === 1 ? "it" : "them"}.
        </p>
      )}
      {origin?.kind === "basic" && origin.retry && (
        <p className="notice notice-warn" role="status" data-testid="basic-why">
          {origin.why === AI_WORDS.busy ? "The AI is busy right now" : origin.why.replace(/\.$/, "")}, so these steps use the form's own words, one per field.{" "}
          <button type="button" className="btn btn-sm" onClick={() => setNonce((n) => n + 1)} data-testid="basic-retry">Try again</button>
        </p>
      )}
      {restored && !changed && (
        <p className="muted wf-saved" role="status" data-testid="wf-restored">
          Picked up where you left off. Your answers were kept on this device{filled.length ? ", and the ones you had filled in are back in the form" : ""}.
        </p>
      )}

      <div className="ws-content wf-grid ws-enter">
        <ol className="wf-steps" aria-label="Steps">
          {steps.map((st, i) => {
            const done = stepAnswered(st, fields, filled, values);
            const shown = done ? shownAnswer(st.fieldIds, fields, values, st.options) : "";
            const state = i === idx ? "current" : done ? "done" : i < idx ? "skipped" : "todo";
            const flagged = st.fieldIds.some((id) => errors.fields[id]);
            return (
              <li key={st.stepId}>
                <button type="button" className={`wf-stepbtn ${state}${flagged ? " flagged" : ""}`} aria-current={i === idx ? "step" : undefined} onClick={() => go(i)}
                  tabIndex={i === Math.min(idx, steps.length - 1) ? 0 : -1} onKeyDown={onStepperKey}>
                  <span className="wf-dot" aria-hidden="true">{done && i !== idx ? "" : i + 1}</span>
                  <span className="wf-q">
                    {st.question}
                    {state === "done" && <span className="visually-hidden"> (answered)</span>}
                    {state === "skipped" && <span className="visually-hidden"> (skipped)</span>}
                    {flagged && <span className="visually-hidden"> (the form shows an error)</span>}
                  </span>
                  {shown && <span className="wf-v">{shown}</span>}
                </button>
              </li>
            );
          })}
        </ol>

        <div className="wf-main">
          {!finished && step && (() => {
            const caption = formatCaption(step);
            const single = stepFields.length === 1;
            const needId = `wf-need-${step.stepId}`;
            return (
              <div className="card wf-card" data-testid="wf-step">
                {/* Narrow (no stepper): one bar says where the person is and how much is answered. */}
                <div className="wf-bar">
                  <p className="progress-label" id="wf-progress-l">
                    Step {idx + 1} of {steps.length} <span className="wf-bar-sep" aria-hidden="true">·</span>{" "}
                    <span className="wf-bar-answered" data-testid="wf-answered">{answered} answered</span>
                  </p>
                  <progress aria-labelledby="wf-progress-l" max={steps.length} value={idx + 1} />
                </div>
                <h3>{step.question}</h3>
                {stepNotFromGuide && fromGuide && (
                  <p className="wf-notguide" data-testid="not-from-guide">
                    {notFromGuideText(fromGuide.guide)} {fromGuide.rest && <PathChip origin={fromGuide.rest} />}
                  </p>
                )}
                <div className={single ? "wf-fields" : "wf-fields cols"}>
                  {stepFields.map((f) => (
                    <div key={f.fieldId} className={f.kind === "textarea" || f.kind === "radio" || f.kind === "checkbox" ? "field wide" : "field"}>
                      {/* The question above is the English; the form's own label is a caption under it, marked with the
                          form's language. A step of several fields names each by its label. */}
                      <div className="wf-labelrow">
                        <label htmlFor={`wf-${f.fieldId}`} className={single ? "wf-label wf-label-quiet" : "wf-label"}>
                          {/* A step titled with the label itself (no AI) does not print it twice. */}
                          {single && cleanLabel(f.label).title === step.question.trim()
                            ? <span className="visually-hidden" lang={formLang}>{f.label}</span>
                            : <><span className="wf-on">On the form:</span> <span lang={formLang}>{f.label}</span></>}
                          {f.required && <span className="req"> (required)</span>}
                        </label>
                        {aiAvailable() && <MeaningAsk field={f} m={meanings} />}
                      </div>
                      <div className="wf-control">
                        <FieldInput f={f} value={values[f.fieldId] ?? ""} onChange={(v) => {
                          pending.current.add(f.fieldId);
                          setValues((x) => ({ ...x, [f.fieldId]: v }));
                          if (scriptProblems[f.fieldId]) setScriptProblems((x) => { const { [f.fieldId]: _gone, ...rest } = x; return rest; });
                        }} format={usefulFormat(step)} labels={optionLabels(step, f.fieldId)} formLang={formLang}
                          problemId={scriptProblems[f.fieldId] ? `wf-${f.fieldId}-script` : undefined} />
                        {carried[f.fieldId] !== undefined && carried[f.fieldId] === values[f.fieldId] && (
                          <small className="muted" data-testid="carried-over">Carried over from the previous page. Check it, then press Next.</small>
                        )}
                        {papered[f.fieldId] !== undefined && papered[f.fieldId] === values[f.fieldId] && (
                          <small className="muted" data-testid="from-papers">From your saved papers on this device. Check it, then press Next.</small>
                        )}
                        {onForm[f.fieldId] !== undefined && onForm[f.fieldId] === values[f.fieldId] && (
                          <small className="muted" data-testid="on-form">Already on the form. Check it, then press Next.</small>
                        )}
                        {scriptProblems[f.fieldId] && (
                          <p className="notice notice-warn wf-script" role="alert" id={`wf-${f.fieldId}-script`} data-testid="script-problem">{scriptProblems[f.fieldId]}</p>
                        )}
                        {(() => {
                          // "Put into <form language>": free text only, on a form in another language, never automatic.
                          const text = (values[f.fieldId] ?? "").trim();
                          if (!trPair || !formLang || !engine.canOfferTranslation(f, structure.lang, readerLang, step.expectedFormat)) return null;
                          const t = tr[f.fieldId];
                          const current = t && t.text === text ? t : undefined;
                          const trNote = translatorNote(trState, structure.lang);
                          const lang = languageName(structure.lang);
                          if (!current && (!text || (already[f.fieldId]?.text === text && already[f.fieldId]?.same === true))) return null;
                          return (
                            <div className="wf-translate" data-testid="translate">
                              {!current && trState !== "unavailable" && (
                                <button type="button" className="btn btn-sm" onClick={() => void putInto(f)} data-testid="translate-offer">Put into {lang}</button>
                              )}
                              {!current && trNote && <small className="muted" data-testid="translate-note">{trNote}</small>}
                              {current?.status === "busy" && (
                                <small role="status" className="muted">
                                  Putting it into {lang} on this device{current.progress !== undefined && current.progress < 1 ? ` (downloading the language pack, ${Math.round(current.progress * 100)}%)` : ""}...
                                </small>
                              )}
                              {current?.status === "failed" && <small role="status" className="muted" data-testid="translate-failed">{current.reason}</small>}
                              {current?.status === "done" && (
                                <div role="status" data-testid="translate-result">
                                  <p><strong>In {lang}:</strong> <span lang={formLang} data-testid="translate-text">{current.translated}</span> <SourceChip meta={current.meta} /></p>
                                  <p><strong>This says:</strong> <span data-testid="translate-back">{current.back}</span></p>
                                  <p className="muted">A machine translation. For an important answer, check it with someone who reads {lang}.</p>
                                  <div className="nav">
                                    <button type="button" className="btn btn-sm btn-primary" onClick={() => chooseTranslation(f, current.translated)} data-testid="translate-use">Use the {lang} words</button>
                                    <button type="button" className="btn btn-sm" onClick={() => setTr((x) => { const { [f.fieldId]: _gone, ...rest } = x; return rest; })} data-testid="translate-keep">Keep my words</button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                        {(f.kind === "select" || f.kind === "radio" || isTickGroup(f)) && !!f.options?.length && !Object.keys(optionLabels(step, f.fieldId)).length && structure.lang !== readerLang && (
                          <small className="muted" data-testid="options-as-written">The choices are as the form writes them, in its own language.</small>
                        )}
                        {errors.fields[f.fieldId] && (
                          <PageError text={errors.fields[f.fieldId]!.text} lang={errLang(errors.fields[f.fieldId]!)} fieldId={f.fieldId}
                            explained={explained[errorKey(readerLang, f.fieldId, errors.fields[f.fieldId]!.text)]} note={note} testId="field-error" />
                        )}
                        {f.kind !== "file" && f.kind !== "checkbox" && (localReady || growing[f.fieldId] !== undefined || !!aid[f.fieldId]) && (
                          <div className="field-tools">
                            {localReady && (
                              <>
                                {hasProfile && <button type="button" className="btn btn-sm" onClick={() => void suggest(f)}>Suggest from my saved answers</button>}
                                {(values[f.fieldId] ?? "").trim() && <button type="button" className="btn btn-sm" onClick={() => void check(f)}>Check this answer</button>}
                              </>
                            )}
                            {growing[f.fieldId] !== undefined
                              ? <span className="muted" aria-busy="true" data-testid="suggest-growing">Suggesting: {growing[f.fieldId]}</span>
                              : aid[f.fieldId] && <span role="status">{aid[f.fieldId]?.text} <SourceChip meta={aid[f.fieldId]!.meta} /></span>}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                  {/* What a label means: under the step's fields, the full width, so paired inputs stay side by side. */}
                  {aiAvailable() && stepFields.map((f) => <MeaningBody key={`m-${f.fieldId}`} field={f} m={meanings} formLang={formLang} />)}
                </div>
                {/* Question, field, then the help: how to write it, what it means, and what the instructions say. */}
                {caption && <p className="wf-fmt" data-testid="wf-format">{caption}</p>}
                {step.explanation && <p className="wf-expl">{step.explanation}</p>}
                {quote && fromGuide && (
                  <figure className="wf-official" data-testid="guide-quote">
                    <figcaption>{quoteCaption(fromGuide.guide, quote.lang)}:</figcaption>
                    <blockquote lang={quote.lang} cite={quote.url ?? fromGuide.guide.instructionsUrl}>{quote.text}</blockquote>
                    {quote.url && <a href={quote.url} target="_blank" rel="noopener noreferrer">Where this is written</a>}
                  </figure>
                )}
                {/* Why suggestions and checks cannot run: said once per step, below its fields (never under each one). */}
                {!localReady && stepFields.some((f) => f.kind !== "file" && f.kind !== "checkbox") && (
                  <p className="muted wf-model-note" data-testid="suggest-note">
                    {modelNote(model.state)}
                    {model.state === "downloadable" && (
                      <>{" "}<button type="button" className="btn btn-sm" onClick={() => void model.download()} data-testid="suggest-download">Download</button></>
                    )}
                  </p>
                )}
                {problem && (
                  <div className="notice notice-warn" role="alert" data-testid="write-problem">
                    <p>{writeProblemText(problem, (id) => fields.get(id)?.label || id)}</p>
                    <div className="nav">
                      <button type="button" className="btn btn-sm" onClick={showOriginal}>Show original form</button>
                      {problem.unreachable && <button type="button" className="btn btn-sm" onClick={() => void commit(false)}>Try again</button>}
                      <button type="button" className="btn btn-sm btn-quiet" onClick={() => go(idx + 1)}>Go to the next step</button>
                    </div>
                  </div>
                )}
                {/* Why Next waits: told to assistive technology with Next itself, and on hover; the disabled button says the rest. */}
                {missing.length > 0 && <p className="visually-hidden" id={needId}>Fill in the required answer to continue, or skip this step.</p>}

                {/* The choice is kept for the whole guide: offered on the first step (and again at the finish). */}
                {(idx === 0 || remember) && (
                  <label className="remember">
                    <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                    Remember my answers on this device only, to suggest them next time
                  </label>
                )}

                <div className="nav wf-foot-nav">
                  <button type="button" className="btn" disabled={idx === 0} onClick={() => go(idx - 1)}>Back</button>
                  <span className="ws-grow" />
                  <button type="button" className="btn btn-quiet" onClick={() => void commit(true)}>Skip</button>
                  <button type="button" className="btn btn-primary" disabled={missing.length > 0} onClick={() => void commit(false)}
                    aria-describedby={missing.length > 0 ? needId : undefined} title={missing.length > 0 ? "Answer the required field, or skip this step" : undefined}>
                    {idx === steps.length - 1 ? "Finish" : "Next"}
                  </button>
                </div>
              </div>
            );
          })()}

          {finished && (
            <FinishCard finish={finish} steps={steps} fields={fields} formLang={formLang} saveCopy={!!saveCopy}
              go={go} showOriginal={askFirst("show", showOriginal)} saveButton={saveButton(true, askFirst("save", () => void saveCopy?.()))}
              ask={askedOnce && finish?.status === "done" ? finishAsk(finish.rows) : null}
              onContinue={() => { const what = askedOnce; setAskedOnce(null); if (what === "save") void saveCopy?.(); else showOriginal(); }}
              remember={<label className="remember">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                Remember my answers on this device only, to suggest them next time
              </label>} />
          )}

          {/* What stays on this device, and the ways to forget it: one line, opened on demand. */}
          {(guideStore || savedCount > 0 || formWords.ready) && (
            <details className="wf-foot" data-testid="wf-foot">
              <summary>Your answers stay on this device</summary>
              {guideStore && (
                <p className="muted wf-saved" data-testid="wf-kept">
                  {forgotten
                    ? "Your answers to this form were forgotten on this device. What is already filled in on the page stays there."
                    : "Your answers to this form are kept on this device until you close the tab, so a reload does not lose them."}
                  {!forgotten && <>{" "}<button type="button" className="btn btn-quiet btn-sm" onClick={() => void forget()}>Forget my answers</button></>}
                </p>
              )}
              {savedCount > 0 && (
                <p className="muted wf-saved" data-testid="wf-saved-answers">
                  {savedCount} saved {savedCount === 1 ? "answer is" : "answers are"} on this device only.{" "}
                  <button type="button" className="btn btn-quiet btn-sm" onClick={() => { clearProfile(); clearPapers(); setProfile({}); setPaperCount(0); }}>Delete them</button>
                </p>
              )}
              <MyFormWords words={formWords} />
            </details>
          )}
        </div>
      </div>
    </section>
  );
}

/** A field's status needs the person before the form goes: a required answer is empty, the form shows an error for it,
 *  or it changed on the form since they answered. */
const NEEDS_YOU = new Set<AccountStatus>(["required-empty", "page-error", "changed"]);

/**
 * The finish, as a verdict: "Ready to send" or "N answers still needed" (re-read from the form, no AI), the counts as
 * three chips, the rows that need the person first (one button per step), and the rest folded under "See all".
 */
function FinishCard({ finish, steps, fields, formLang, saveCopy, go, showOriginal, saveButton, ask, onContinue, remember }: {
  finish: Finish | null; steps: WizardStep[]; fields: Map<string, FieldStructure>; formLang?: string; saveCopy: boolean;
  go: (n: number) => void; showOriginal: () => void; saveButton: ReactNode; ask: string | null; onContinue: () => void; remember: ReactNode;
}) {
  const done = finish?.status === "done" ? finish : null;
  const rows = done?.rows ?? [];
  const isFilled = (r: AccountRow) => !!done && r.status === "ok" && hasAnswer(fields.get(r.fieldId) as FieldStructure, done.held[r.fieldId]);
  const needed = rows.filter((r) => NEEDS_YOU.has(r.status)).length;
  const unsure = rows.filter((r) => r.status === "unconfirmed").length;
  const filledN = rows.filter(isFilled).length;
  const emptyN = rows.length - filledN - needed - unsure;
  const heading = !done ? "Checking your answers" : needed ? `${needed} ${needed === 1 ? "answer" : "answers"} still needed` : saveCopy ? "Ready to save" : "Ready to send";

  // Rows grouped by their step (the question once), in the form's order; a row with no step is a group of its own.
  const groups: { key: string; at: number; rows: AccountRow[] }[] = [];
  for (const r of rows) {
    const at = r.stepId ? steps.findIndex((st) => st.stepId === r.stepId) : -1;
    const key = at >= 0 ? `s${at}` : `f${r.fieldId}`;
    const g = groups.find((x) => x.key === key);
    if (g) g.rows.push(r); else groups.push({ key, at, rows: [r] });
  }
  const problem = (g: { rows: AccountRow[] }) => g.rows.some((r) => NEEDS_YOU.has(r.status) || r.status === "unconfirmed");
  const problems = groups.filter(problem);
  const fine = groups.filter((g) => !problem(g));
  const fineRows = fine.reduce((n, g) => n + g.rows.length, 0);

  const group = (g: { key: string; at: number; rows: AccountRow[] }, i: number, isProblem: boolean) => {
    const st = g.at >= 0 ? steps[g.at] : undefined;
    const first = fields.get(g.rows[0]!.fieldId) as FieldStructure;
    const empty = g.rows.some((r) => r.status === "required-empty");
    return (
      <li key={g.key} className={isProblem ? "wf-group wf-group-problem" : "wf-group"} data-testid="account-group">
        <div className="wf-group-head">
          <span className="wf-account-q">{st ? st.question : <span lang={formLang}>{first.label}</span>}</span>
          {g.at >= 0 && (
            <button type="button" className={isProblem ? (i === 0 ? "btn btn-primary btn-sm" : "btn btn-sm") : "btn btn-quiet btn-sm"} onClick={() => go(g.at)} data-testid="account-go">
              {isProblem ? (empty ? "Answer it" : "Check it") : "Edit"}
            </button>
          )}
        </div>
        <ul className="wf-group-rows">
          {g.rows.map((r) => {
            const f = fields.get(r.fieldId) as FieldStructure;
            const shownNow = done ? shownAnswer([r.fieldId], fields, done.held, st?.options) : "";
            return (
              <li key={r.fieldId} className={`wf-account-row wf-account-${r.status}`} data-testid="account-row" data-field={r.fieldId} data-status={r.status}>
                {st && <span className="wf-orig wf-account-f" lang={formLang}>{f.label}</span>}
                <span className="wf-account-v">{shownNow || <span className="muted">(empty)</span>}</span>
                {r.status !== "ok" && <span className="wf-account-s">{ACCOUNT_WORDS[r.status]}</span>}
              </li>
            );
          })}
        </ul>
      </li>
    );
  };

  return (
    <div className="card wf-card" data-testid="wf-done" data-verdict={!done ? undefined : needed ? "needed" : "ready"}>
      <h3 className={needed ? "wf-verdict wf-verdict-warn" : "wf-verdict"}>{heading}</h3>
      <p className="wf-account-head">
        {done && (
          <>
            <span className="chip" data-testid="count-filled">{filledN} filled</span>
            <span className="chip" data-testid="count-empty">{emptyN} left empty</span>
            <span className={needed ? "chip chip-needed" : "chip"} data-testid="count-needed">{needed} needed</span>
            {unsure > 0 && <span className="chip" data-testid="count-unsure">{unsure} not confirmed</span>}
          </>
        )}
        <span className="chip chip-basic" data-testid="account-chip" title="Distill read the form again and compared it with your answers. No AI ran.">No AI used</span>
      </p>
      {finish?.status === "reading" && <p role="status" className="muted">Reading the form again to check every answer...</p>}
      {finish?.status === "failed" && (
        <p className="notice notice-warn" role="status" data-testid="account-failed">
          The check could not finish: Distill could not read the form again. Look over every answer on the form itself.
        </p>
      )}
      {done && (
        <>
          <p className="muted wf-account-count" data-testid="account-count">
            {filledN} {filledN === 1 ? "field is" : "fields are"} filled in on {saveCopy ? "a copy of the form" : "the original form"}, read back from it just now.
            {unsure > 0 && ` Distill could not confirm ${unsure} more: check ${unsure === 1 ? "it" : "them"} on the form itself.`}
            {saveCopy ? " Look it over, then save the copy. The file you opened stays as it was." : " Look it over before you send it."}
          </p>
          {problems.length > 0 && <ul className="wf-account wf-account-problems" data-testid="wf-account-problems">{problems.map((g, i) => group(g, i, true))}</ul>}
          {fine.length > 0 && (
            <details className="wf-account-all" data-testid="wf-account-all">
              <summary>{problems.length ? `See the other ${fineRows} ${fineRows === 1 ? "answer" : "answers"}` : `See all ${fineRows} ${fineRows === 1 ? "answer" : "answers"}`}</summary>
              <ul className="wf-account" data-testid="wf-account">{fine.map((g, i) => group(g, i, false))}</ul>
            </details>
          )}
        </>
      )}
      {ask && (
        <div className="notice notice-warn" role="alert" data-testid="account-ask">
          <p>{ask}</p>
          <div className="nav">
            <button type="button" className="btn btn-sm" onClick={onContinue}>Continue anyway</button>
          </div>
        </div>
      )}
      {remember}
      <div className="nav">
        <button type="button" className="btn" onClick={() => go(Math.max(steps.length - 1, 0))}>Back</button>
        <button type="button" className={saveCopy || needed ? "btn" : "btn btn-primary"} onClick={showOriginal}>Show original form</button>
        {saveButton}
      </div>
    </div>
  );
}

/** An option as the person reads it: in the reader's language with the form's own words muted beside it (marked with the
 *  form's language), or the form's words alone when there is no translation. */
function OptionText({ o, labels, formLang }: { o: { value: string; label: string }; labels: Record<string, string>; formLang?: string }) {
  const t = labels[o.value];
  if (!t) return <>{o.label}</>;
  return <>{t} <span className="wf-orig" lang={formLang} data-testid="option-original">{o.label}</span></>;
}

function FieldInput({ f, value, onChange, format, labels = {}, formLang, problemId }: {
  f: FieldStructure; value: string; onChange: (v: string) => void; format?: string;
  /** The id of the sentence that says the answer cannot be written as it is (the script check). */
  problemId?: string;
  /** Option value -> the option in the reader's language (from the step, through the door). */
  labels?: Record<string, string>;
  formLang?: string;
}) {
  const id = `wf-${f.fieldId}`;
  const describedBy = [format ? `${id}-fmt` : "", problemId ?? ""].filter(Boolean).join(" ") || undefined;
  const common = { id, "aria-required": f.required || undefined, "aria-describedby": describedBy, "aria-invalid": problemId ? true : undefined } as const;
  const fmt = format ? <span id={`${id}-fmt`} className="visually-hidden">Format {format}</span> : null;
  switch (f.kind) {
    case "select":
      // A custom dropdown whose list the page has not shown yet has no options to offer: the answer is typed, and
      // Distill chooses the matching option in the page (or says it could not).
      if (!f.options?.length) break;
      return (
        <>
          <select {...common} value={value} onChange={(e) => onChange(e.target.value)}>
            <option value="">Choose...</option>
            {/* An <option> holds text only: the reader's words, then the form's own in brackets. The value written is the option's. */}
            {(f.options ?? []).map((o) => <option key={o.value} value={o.value}>{labels[o.value] ? `${labels[o.value]} (${o.label})` : o.label}</option>)}
          </select>{fmt}
        </>
      );
    case "radio":
      if (f.options?.length) {
        return (
          <div role="radiogroup" aria-labelledby={id}>
            {f.options.map((o) => (
              <label key={o.value} className="choice"><input type="radio" name={id} checked={value === o.value} onChange={() => onChange(o.value)} /> <OptionText o={o} labels={labels} formLang={formLang} /></label>
            ))}
          </div>
        );
      }
      break;
    case "checkbox": {
      if (isTickGroup(f)) {
        // One tick per option, holding the comma list of option values the write path sets the whole group to, so a box
        // the person did not untick stays ticked.
        const ticked = tickedValues(f, value);
        const toggle = (v: string, on: boolean) => {
          const next = new Set(ticked);
          if (on) next.add(v); else next.delete(v);
          onChange((f.options ?? []).filter((o) => next.has(o.value)).map((o) => o.value).join(","));
        };
        return (
          <div role="group" aria-label={f.label} id={id}>
            {(f.options ?? []).map((o) => (
              <label key={o.value} className="choice"><input type="checkbox" checked={ticked.includes(o.value)} onChange={(e) => toggle(o.value, e.target.checked)} /> <OptionText o={o} labels={labels} formLang={formLang} /></label>
            ))}
          </div>
        );
      }
      const on = f.options?.[0]?.value ?? "true";
      return <label className="choice"><input {...common} type="checkbox" checked={value !== "" && value !== "false"} onChange={(e) => onChange(e.target.checked ? on : "")} /> Yes</label>;
    }
    case "textarea":
      return <><textarea {...common} rows={4} value={value} onChange={(e) => onChange(e.target.value)} />{fmt}</>;
    case "file":
      return <p className="muted" id={id}>This field needs a file. Please choose it in the original form.</p>;
    default:
      break;
  }
  const type = f.kind === "email" ? "email" : f.kind === "tel" ? "tel" : "text";
  const inputMode = f.kind === "number" ? "numeric" : undefined;
  return <><input {...common} type={type} inputMode={inputMode} value={value} placeholder={format ?? f.placeholder} onChange={(e) => onChange(e.target.value)} autoComplete="off" />{fmt}</>;
}
