import { useEffect, useState, type ReactNode } from "react";
import type { PageModel, RecastNode, RepairResult } from "@distill/engine";
import { aiAvailable, run, type WorkPlace } from "../ai";
import { useAgentActive } from "./agentQueue";
import { enabledRecastKinds } from "./config";
import { engine } from "./engine";
import { AiProblem, SourceChip, type AiMeta } from "./chips";
import { enter, LayoutSkeleton, WorkStatus } from "./loading";

/** The first words of a block, to name it on a "From the page" link. */
export function blockSnippet(text: string | undefined, words = 6): string {
  const all = (text ?? "").split("\n")[0]?.trim().split(/\s+/).filter(Boolean) ?? [];
  return all.length > words ? `${all.slice(0, words).join(" ")}...` : all.join(" ");
}

/** Kinds that need the full width of the layout grid: the summary leads, key facts and comparisons need the room. */
const WIDE = new Set<RecastNode["kind"]>(["summary", "comparison", "keyFacts"]);

/**
 * Which nodes span the full width, so the two-column grid has no holes: the wide kinds, plus a half-width node that
 * would sit alone in its row (before a wide node, or last).
 */
export function wideNodes(nodes: readonly RecastNode[]): boolean[] {
  const wide = nodes.map((n) => WIDE.has(n.kind));
  let open = -1; // the index of a half-width node waiting for a partner in its row
  wide.forEach((w, i) => {
    if (w) {
      if (open >= 0) wide[open] = true;
      open = -1;
    } else if (open >= 0) {
      open = -1;
    } else {
      open = i;
    }
  });
  if (open >= 0) wide[open] = true;
  return wide;
}

/** Where a node came from: one quiet link per card ("Source", or "Sources (n)" opening the list). */
function Sources({ ids, onSource, textOf }: { ids: readonly string[]; onSource: (blockId: string) => void; textOf?: (blockId: string) => string | undefined }) {
  if (ids.length === 0) return null;
  if (ids.length === 1) {
    const words = blockSnippet(textOf?.(ids[0]!));
    return (
      <button type="button" className="src" onClick={() => onSource(ids[0]!)} title={words ? `Show in the page: ${words}` : "Show where this is in the page"}>
        Source
      </button>
    );
  }
  return (
    <details className="src-list">
      <summary>Sources ({ids.length})</summary>
      <ul>
        {ids.map((id) => {
          const words = blockSnippet(textOf?.(id));
          return (
            <li key={id}>
              <button type="button" className="src" title="Show where this is in the page"
                onClick={(e) => { e.currentTarget.closest("details")?.removeAttribute("open"); onSource(id); }}>{words || "Show in the page"}</button>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

/** One component per kind of the closed vocabulary. Text goes in as React text: never HTML. */
export function NodeView({ node, onSource, textOf, i = 0, wide }: { node: RecastNode; onSource: (blockId: string) => void; textOf?: (blockId: string) => string | undefined; i?: number; wide?: boolean }) {
  const sources = <Sources ids={node.sourceBlockIds.slice(0, 3)} onSource={onSource} textOf={textOf} />;
  let body: ReactNode;
  switch (node.kind) {
    case "summary":
      body = <p>{node.text}</p>;
      break;
    case "keyFacts":
      body = <dl className="facts">{(node.facts ?? []).map((f, i) => <div key={i}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>;
      break;
    case "steps":
      body = <ol>{(node.items ?? []).map((t, i) => <li key={i}>{t}</li>)}</ol>;
      break;
    case "checklist":
      body = <ul className="checklist">{(node.items ?? []).map((t, i) => <li key={i}><label><input type="checkbox" /> {t}</label></li>)}</ul>;
      break;
    case "comparison": {
      const cols = node.columns ?? [];
      body = (
        <div className="table-wrap">
          <table>
            <thead><tr>{cols.map((c, i) => <th key={i} scope="col">{c}</th>)}</tr></thead>
            <tbody>{(node.rows ?? []).map((r, ri) => <tr key={ri}>{r.map((c, ci) => (ci === 0 ? <th key={ci} scope="row">{c}</th> : <td key={ci}>{c}</td>))}</tr>)}</tbody>
          </table>
        </div>
      );
      break;
    }
    case "timeline":
      body = <ol className="timeline">{(node.events ?? []).map((e, i) => <li key={i}><strong>{e.when}</strong> {e.what}</li>)}</ol>;
      break;
    case "callout":
      body = <p>{node.text}</p>;
      break;
  }
  const tone = node.kind === "callout" ? `callout-${node.tone ?? "info"}` : "";
  // A tone label only where it changes what the person does: a warning or a deadline. The kind names stay internal.
  const toneName = node.kind === "callout" ? (node.tone === "deadline" ? "Deadline" : node.tone === "warning" ? "Warning" : null) : null;
  const isWide = wide ?? WIDE.has(node.kind);
  return (
    <section className={`node node-${node.kind} ${tone}${isWide ? " node-wide" : ""}`} data-kind={node.kind} style={enter(i)}>
      {(toneName || node.title || node.sourceBlockIds.length > 0) && (
        <div className="node-head">
          <div className="node-titles">
            {toneName && <p className="tone-label">{toneName}</p>}
            {node.title && <h3>{node.title}</h3>}
          </div>
          {sources}
        </div>
      )}
      {body}
    </section>
  );
}

// ---- the built layout, kept per page ------------------------------------------------------------------------------
// Switching tabs unmounts Recast. The last layout for the same page is kept here, so coming back shows it again with no
// second AI call; only "Rebuild the layout" asks the model again. Model output only (it passed validateAndRepair), never
// a person's values.

interface Built { repair: RepairResult; meta: AiMeta }

const CACHE_SIZE = 20;
const built = new Map<string, Built>();

/** FNV-1a over the blocks, so the same URL with changed content is a different page. */
function contentHash(page: PageModel): string {
  let h = 0x811c9dc5;
  for (const b of page.blocks) {
    const s = JSON.stringify([b.id, b.kind, b.level ?? 0, b.text, b.rows ?? []]);
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  }
  return (h >>> 0).toString(16);
}

export const layoutKey = (page: PageModel): string => `${page.url}#${contentHash(page)}`;

function remember(key: string, entry: Built): void {
  built.delete(key);
  built.set(key, entry);
  while (built.size > CACHE_SIZE) built.delete(built.keys().next().value as string);
}

/** How many sections the kept layout of this page has, or null when none was built yet. */
export function keptSections(page: PageModel): number | null {
  return built.get(layoutKey(page))?.repair.nodes.length ?? null;
}

/** Tests only: forget every kept layout. */
export function forgetLayouts(): void {
  built.clear();
}

interface Props {
  page: PageModel;
  enabled: boolean;
  /** The focus view, shown when no node survives or the AI is off. */
  fallback: ReactNode;
  /** The page as written with no AI run of its own, shown under the one notice when the layout call fails, so a failed
   *  call never stacks a second error notice (the focus view's own run). `fallback` is shown when it is absent. */
  asWritten?: ReactNode;
  onSource: (blockId: string) => void;
  /** Told how many sections are shown once a layout is built or found kept (the sidebar's count). */
  onSections?: (n: number) => void;
}

export function Recast({ page, enabled, fallback, asWritten, onSource, onSections }: Props) {
  const key = layoutKey(page);
  const [repair, setRepair] = useState<RepairResult | null>(() => built.get(key)?.repair ?? null);
  const [meta, setMeta] = useState<AiMeta | null>(() => built.get(key)?.meta ?? null);
  const [busy, setBusy] = useState(false);
  /** Where the layout is being built, once that is certain (the loading line); the chip says where it ran. */
  const [place, setPlace] = useState<WorkPlace | null>(null);
  const [error, setError] = useState<unknown>(null);
  /** Bumped by "Try again" and by "Rebuild the layout" (which first forgets the kept layout), to build again. */
  const [attempt, setAttempt] = useState(0);
  const canAi = aiAvailable(useAgentActive());

  useEffect(() => {
    setError(null);
    const kept = built.get(key);
    if (kept) {
      setRepair(kept.repair); setMeta(kept.meta);
      return;
    }
    setRepair(null); setMeta(null);
    if (!enabled || !canAi || page.blocks.length === 0) return;
    let live = true;
    setBusy(true);
    setPlace(null);
    (async () => {
      try {
        const kinds = await enabledRecastKinds();
        const prompt = await engine.prompts.recast(page, kinds);
        const r = await run<unknown>("recast", prompt, engine.schemas.recast, { page, kinds }, { onPlace: (p) => { if (live) setPlace(p); } });
        const fixed = await engine.validateAndRepair(r.data, kinds); // the ONE door
        const m: AiMeta = { source: r.source, reason: r.reason, ms: r.ms };
        remember(key, { repair: fixed, meta: m });
        if (!live) return;
        setRepair(fixed);
        setMeta(m);
      } catch (e) {
        if (live) setError(e);
      } finally {
        if (live) setBusy(false);
      }
    })();
    return () => { live = false; };
    // `page` is covered by `key` (its url and content); a new object for the same page reuses the kept layout.
  }, [key, enabled, canAi, attempt]);

  useEffect(() => { if (repair) onSections?.(repair.nodes.length); }, [repair, onSections]);

  const rebuild = () => { built.delete(key); setAttempt((n) => n + 1); };
  const rebuildButton = (
    <button type="button" className="btn btn-quiet btn-sm btn-icon" onClick={rebuild} data-testid="recast-rebuild"
      aria-label="Rebuild the layout" title="Rebuild the layout">
      <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4" /></svg>
    </button>
  );

  const note = (n: ReactNode) => <div className="ws-content">{n}</div>;
  if (!enabled) return <>{note(<p className="notice" role="status">The Layout view is switched off in your settings. Here is Read.</p>)}{fallback}</>;
  if (!canAi) return <>{note(<p className="notice" role="status" data-testid="recast-off">The Layout view needs AI, which is off here. Here is Read.</p>)}{fallback}</>;
  if (busy) {
    return (
      <section aria-labelledby="rc-h" className="recast">
        <div className="ws-toolbar">
          <h2 id="rc-h" className="ws-tool-label">Layout</h2>
        </div>
        {/* One status line, right above the shape of what is coming (not in the toolbar's far corner). */}
        <div className="ws-content">
          <WorkStatus what="Building a clearer layout" place={place} />
          <LayoutSkeleton />
        </div>
      </section>
    );
  }
  if (error !== null) {
    const after = asWritten !== undefined ? "Here is the page as written." : "Here is Read instead.";
    return <>{note(<AiProblem error={error} after={after} onRetry={() => setAttempt((n) => n + 1)} />)}{asWritten ?? fallback}</>;
  }
  if (!repair) return null;
  if (repair.nodes.length === 0) {
    return (
      <>
        {note(
          <p className="notice" role="status" data-testid="recast-fallback">
            Nothing could be shown in the Layout view ({repair.dropped} could not be displayed), so here is Read.{" "}
            <button type="button" className="btn btn-sm" onClick={rebuild} data-testid="recast-rebuild">Rebuild the layout</button>
          </p>,
        )}
        {fallback}
      </>
    );
  }
  const n = repair.nodes.length;
  const texts = new Map(page.blocks.map((b) => [b.id, b.text]));
  const wide = wideNodes(repair.nodes);
  return (
    <section aria-labelledby="rc-h" className="recast">
      <div className="ws-toolbar">
        <h2 id="rc-h" className="ws-tool-label">Layout</h2>
        {/* The door's count stays on screen (law): kept sections, and how many were left out. */}
        <span data-testid="recast-count" className="muted">
          {/* On a phone the kept count folds away so the toolbar stays one row; what was left out always shows. */}
          <span className="rc-kept">{n} {n === 1 ? "section" : "sections"}{repair.dropped > 0 ? ", " : ""}</span>
          {repair.dropped > 0 ? `${repair.dropped} left out` : ""}
        </span>
        <span className="ws-grow" />
        {rebuildButton}
        {meta && <SourceChip meta={meta} />}
      </div>
      <div className="ws-content">
        {repair.dropped > 0 && repair.reasons.length > 0 && (
          <details className="ws-why"><summary>Why {repair.dropped === 1 ? "1 section was" : `${repair.dropped} sections were`} left out</summary><ul>{repair.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul></details>
        )}
        <div className="layout-grid ws-enter">
          {repair.nodes.map((node, i) => <NodeView key={i} node={node} onSource={onSource} textOf={(id) => texts.get(id)} i={i} wide={wide[i]} />)}
        </div>
      </div>
    </section>
  );
}
