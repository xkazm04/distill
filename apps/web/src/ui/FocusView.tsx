import { useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent, type PointerEvent } from "react";
import type { Block, PageModel, UserSettingsDoc } from "@distill/engine";
import { aiAvailable, run, type WorkPlace } from "../ai";
import { useAgentActive } from "./agentQueue";
import { engine } from "./engine";
import { AiProblem, SourceChip, type AiMeta } from "./chips";
import { BlocksSkeleton, enter, WorkStatus } from "./loading";

type Simplified = Record<string, string>;

/** The one door for simplified text lives in the engine (the agent's answers pass it too). */
export const parseSimplified = engine.parseSimplified;

/** Whether a page has text the simplify prompt is meant to rewrite (paragraphs and lists). */
export const hasProse = (blocks: Block[]): boolean => blocks.some((b) => b.kind === "paragraph" || b.kind === "list");

/** `locatable`: the original is beside the view, so each block takes keyboard focus to point at its source. */
/** `i`: the block's place on the page, for the staggered entrance. */
export function BlockView({ block, text, locatable, i = 0 }: { block: Block; text: string; locatable?: boolean; i?: number }) {
  const a = { id: `block-${block.id}`, "data-block": block.id, tabIndex: locatable ? 0 : undefined, style: enter(i) };
  switch (block.kind) {
    case "heading": {
      const level = Math.min(Math.max(block.level ?? 2, 1), 6);
      const Tag = `h${Math.min(level + 1, 6)}` as "h2";
      return <Tag {...a}>{text}</Tag>;
    }
    case "list":
      return <ul {...a}>{text.split("\n").map((t, i) => <li key={i}>{t}</li>)}</ul>;
    case "quote":
      return <blockquote {...a}>{text}</blockquote>;
    case "code":
      return <pre {...a}><code>{text}</code></pre>;
    case "image":
      // The renderer never fetches an image: it shows the alt text only.
      return <p {...a} className="image-alt">Picture: {text || "no description"}</p>;
    case "table":
      return (
        <div {...a} className="table-wrap">
          <table>
            <tbody>
              {(block.rows ?? []).map((row, r) => (
                <tr key={r}>{row.map((cell, c) => (r === 0 ? <th key={c} scope="col">{cell}</th> : <td key={c}>{cell}</td>))}</tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    default:
      return <p {...a}>{text}</p>;
  }
}

interface Props {
  page: PageModel;
  settings: UserSettingsDoc;
  onSettings: (s: UserSettingsDoc) => void;
  scrollToBlock?: string | null;
  /** Present only while the original is beside: the block the person points at or focuses, null when they leave. */
  onLocate?: (blockId: string | null) => void;
  /** The page as written, with no AI run and no reading-level choice: the new layout's fallback after its AI call
   *  failed, under that view's one notice. */
  asWritten?: boolean;
  /** Present when the page has a form: Read offers the step-by-step guide at its top instead of a list of fields. */
  onFill?: () => void;
  /** Present for short pasted text with no form (a letter, a notice): Read offers "What do I have to do?", which opens
   *  Layout (its deadline, steps and key facts). Shown only where the AI can make that layout. */
  onWhatToDo?: () => void;
}

const LEVELS: { value: UserSettingsDoc["readingLevel"]; label: string; hint: string }[] = [
  { value: "plain", label: "Plain", hint: "Shortest and simplest words" },
  { value: "standard", label: "Standard", hint: "Clear and complete" },
  { value: "original", label: "As written", hint: "The page text with no changes" },
];

export function FocusView({ page, settings, onSettings, scrollToBlock, onLocate, asWritten = false, onFill, onWhatToDo }: Props) {
  const [simple, setSimple] = useState<Simplified>({});
  const [meta, setMeta] = useState<AiMeta | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  /** The model answered, but nothing in the answer could be used. */
  const [nothing, setNothing] = useState(false);
  /** The model answered in shape with an empty list: every block was already plain enough. A success, not a failure. */
  const [alreadyPlain, setAlreadyPlain] = useState(false);
  const [attempt, setAttempt] = useState(0);
  /** Where the simplifying works, once that is certain (the loading line); the chip says where it ran. */
  const [place, setPlace] = useState<WorkPlace | null>(null);

  const level = asWritten ? "original" : settings.readingLevel;
  // Choosing "My agent" (or its connection coming and going) reads the page again with whoever does the work now.
  const agentOn = useAgentActive();
  const canAi = aiAvailable(agentOn);

  // A layout effect, so a new reading level shows its loading state in the same frame instead of the old text first.
  useLayoutEffect(() => {
    setSimple({});
    setMeta(null);
    setError(null);
    setNothing(false);
    setAlreadyPlain(false);
    setPlace(null);
    if (level === "original" || !canAi || page.blocks.length === 0) return;
    let live = true;
    setBusy(true);
    (async () => {
      try {
        const prompt = await engine.prompts.simplifyBlocks(page, level, settings.readerLang);
        const r = await run<unknown>("simplifyBlocks", prompt, engine.schemas.simplify, { page }, { onPlace: (p) => { if (live) setPlace(p); } });
        if (!live) return;
        const parsed = parseSimplified(r.data, page.blocks);
        setSimple(parsed);
        // An answer with nothing usable is not shown as a result: no source chip, a plain note instead.
        const answeredEmpty = Array.isArray((r.data as { blocks?: unknown })?.blocks) && (r.data as { blocks: unknown[] }).blocks.length === 0;
        if (Object.keys(parsed).length === 0 && hasProse(page.blocks) && !answeredEmpty) setNothing(true);
        else {
          setMeta({ source: r.source, reason: r.reason, ms: r.ms });
          if (answeredEmpty) setAlreadyPlain(true);
        }
      } catch (e) {
        if (live) setError(e);
      } finally {
        if (live) setBusy(false);
      }
    })();
    return () => { live = false; };
  }, [page, level, settings.readerLang, canAi, agentOn, attempt]);

  useEffect(() => {
    if (scrollToBlock) document.getElementById(`block-${scrollToBlock}`)?.scrollIntoView({ block: "center" });
  }, [scrollToBlock]);

  // Pointing at the source while the original is beside: the block under the pointer or with focus, one call per
  // change, null when the person leaves the text.
  const pointed = useRef<string | null>(null);
  useEffect(() => { pointed.current = null; }, [onLocate]);
  const point = (id: string | null) => {
    if (!onLocate || id === pointed.current) return;
    pointed.current = id;
    onLocate(id);
  };
  const blockOf = (t: EventTarget | null): string | null =>
    t instanceof Element ? t.closest("[data-block]")?.getAttribute("data-block") ?? null : null;
  const locating = onLocate ? {
    onPointerOver: (e: PointerEvent) => point(blockOf(e.target)),
    onPointerLeave: () => point(null),
    onFocus: (e: FocusEvent) => point(blockOf(e.target)),
    onBlur: (e: FocusEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) point(null); },
  } : {};

  const levelLabel = useId();

  return (
    <section aria-labelledby="focus-h" className="ws-read">
      <h2 id="focus-h" className="visually-hidden">Read</h2>
      <div className="ws-toolbar">
        {asWritten ? <span className="ws-tool-label">The page as written</span> : (
          <>
            <span className="ws-tool-label" id={levelLabel}>Reading level</span>
            <div className="seg levels" role="radiogroup" aria-labelledby={levelLabel}>
              {LEVELS.map((l) => (
                <label key={l.value} className={level === l.value ? "on" : ""} title={l.hint}>
                  <input type="radio" className="visually-hidden" name="level" value={l.value} checked={level === l.value}
                    onChange={() => onSettings({ ...settings, readingLevel: l.value })} />
                  <span>{l.label}</span>
                </label>
              ))}
            </div>
          </>
        )}
        <span className="ws-grow" />
        {meta && <SourceChip meta={meta} />}
        {!asWritten && level !== "original" && !canAi && <span role="status" className="muted">AI is off, so this is the page text as written.</span>}
      </div>
      <div className="ws-content">
        {onFill && !asWritten && (
          <p className="ws-cta" data-testid="read-form-cta">
            <span>This page has a form.</span>
            <button type="button" className="btn btn-sm btn-primary" onClick={onFill}>Fill it in step by step</button>
          </p>
        )}
        {onWhatToDo && !asWritten && canAi && (
          <p className="ws-ask">
            <button type="button" className="btn btn-sm" onClick={onWhatToDo} data-testid="read-what-to-do">What do I have to do?</button>
          </p>
        )}
        {error !== null && <AiProblem error={error} after="Showing the page as written." onRetry={() => setAttempt((n) => n + 1)} />}
        {alreadyPlain && (
          <p className="notice" role="status" data-testid="simplify-already-plain">This page is already easy to read, so nothing was changed.</p>
        )}
        {nothing && (
          <p className="notice" role="status" data-testid="simplify-nothing">
            Could not simplify this time. Showing the page as written.{" "}
            <button type="button" className="btn btn-sm" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
          </p>
        )}

        {busy ? (
          <div className="reading">
            {/* One status line, right above the shape of what is coming (not in the toolbar's far corner). */}
            <WorkStatus what="Making this easier to read" place={place} />
            <h2 className="page-title">{page.title}</h2>
            <BlocksSkeleton blocks={page.blocks} />
          </div>
        ) : (
          // Keyed by what is shown, so new text (another level, a fresh answer) enters instead of popping in.
          <article key={`${level}:${meta ? "ai" : "page"}`} className={onLocate ? "reading ws-enter locating" : "reading ws-enter"} lang={page.lang} {...locating}>
            <h2 className="page-title">{page.title}</h2>
            {page.blocks.length === 0 && <p>No readable text was found on this page.</p>}
            {page.blocks.map((b, i) => <BlockView key={b.id} block={b} text={simple[b.id] ?? b.text} locatable={!!onLocate} i={i + 1} />)}
          </article>
        )}
      </div>
    </section>
  );
}
