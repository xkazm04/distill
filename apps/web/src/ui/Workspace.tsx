import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from "react";
import type { PageModel, UserSettingsDoc } from "@distill/engine";
import { accountState, isFirebaseConfigured, LINK_WORDS, linkGoogle, linkSwitchedAccount, onRemoteConfigChange, type AccountState } from "../firebase";
import { DEFAULT_SETTINGS, loadLocalSettings, loadRemoteSettings, saveSettings } from "./data";
import { ConfigNotice, ModelRow, WhereResults } from "./chips";
import { languageName } from "../translator";
import { FocusView } from "./FocusView";
import { HandrailPanel, useHandrail } from "./HandrailPanel";
import { AgentWaiting } from "./AgentWaiting";
import { forgetLayouts, keptSections, Recast } from "./Recast";
import { Wayfill } from "./Wayfill";
import type { HandrailPort } from "./handrailTypes";
import type { GuideStore } from "./guideStore";
import type { GuideLibrary } from "./guides";
import type { LocateTarget, PageHost } from "./host";
import { clampSplit, readOriginal, readSplit, SPLIT, writeOriginal, writeSplit, type OriginalLayout } from "./prefs";
import { useLocalModel } from "./useLocalModel";
import { PageSkeleton } from "./loading";

export type Tab = "focus" | "wayfill" | "recast" | "handrail";
/** Where the original page is: hidden, beside Distill (web, wide screens), or in place of Distill. */
export type OriginalMode = "hide" | "beside" | "full";

/** The main area must be at least this wide (px) for the original to sit beside Distill. While the original is beside,
 *  the sidebar folds to an icon rail (RAIL_WIDTH), so a 1280px laptop has room for both. */
export const BESIDE_MIN_WIDTH = 880;
/** The sidebar folded to its icon rail (3.5rem), while the original is beside Distill. */
export const RAIL_WIDTH = 56;
/** At most this wide (px), the workbench is compact: a top bar, a strip of views, the sidebar in a drawer. The same
 *  number as the container query in styles.css (56.2rem). */
export const COMPACT_MAX_WIDTH = 899;
/** Pasted text this short (blocks) with no form reads as a letter or a notice: Read offers "What do I have to do?". */
export const ASK_MAX_BLOCKS = 12;

const LANGS: [string, string][] = [
  ["en", "English"], ["cs", "Czech"], ["de", "German"], ["es", "Spanish"], ["fr", "French"], ["pl", "Polish"],
  ["uk", "Ukrainian"], ["vi", "Vietnamese"], ["ar", "Arabic"], ["tr", "Turkish"],
];

const ICONS: Record<Tab, ReactNode> = {
  focus: <path d="M3 5.5C5.5 4.5 8.5 4.5 12 6.5c3.5-2 6.5-2 9-1v13c-2.5-1-5.5-1-9 1-3.5-2-6.5-2-9-1zM12 6.5v13" />,
  wayfill: <path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />,
  recast: <path d="M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z" />,
  handrail: <path d="M5 12h14M12 5l7 7-7 7" />,
};


interface Props {
  host: PageHost;
  /** Present only where the agent bridge can exist (the extension). */
  handrail?: HandrailPort | null;
  initialTab?: Tab;
  onTab?: (t: Tab) => void;
  /** Extension: the page was loaded again (a reload or a navigation in the tab); bump to read it afresh. */
  refreshKey?: number;
  /** Extension: the page changed in place (its content or its address, without a load); bump to re-read it without
   *  resetting the views. Read refreshes in place; Fill keeps its place while the form is the same one. */
  changeKey?: number;
  /** Where the form guide keeps its place and answers, on this device only (see guideStore.ts). */
  guideStore?: GuideStore;
  /** Extension: the helper program (Handrail) needs the person's OK first. Present until it is given; the Agent view
   *  offers it as "Connect your helper program". */
  onConnectHelper?: () => void;
  /** The shell's mark, at the top of the sidebar and of the narrow top bar. Without it: the word "Distill". */
  brand?: ReactNode;
  /** The shell's list of pages (links), under "Pages" in the sidebar. */
  pages?: ReactNode;
  /** The shell's own settings (the web app's light and dark choice), inside the sidebar's Settings. */
  footer?: ReactNode;
  /** Where "Home" in the header leads. No Home link without it (the extension has no home page). */
  homeHref?: string;
  /** The guide library (guides/README.md): the web app fetches it from its own origin, the extension bundles it. The
   *  form guide matches it on this device and uses a matching guide before anything else. */
  guides?: GuideLibrary;
  /** The page is text the person pasted (web): when it is short and has no form, Read offers "What do I have to do?",
   *  which opens Layout. */
  pasted?: boolean;
}

/** True when a key press belongs to a field the person is typing in. */
function inEditable(target: EventTarget | null): boolean {
  const el = target instanceof Element ? target : null;
  return !!el && (!!el.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])") || (el as HTMLElement).isContentEditable === true);
}

/** The rendered width of `ref`, kept up to date. */
function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(el.getBoundingClientRect().width);
    measure();
    if (typeof ResizeObserver === "undefined") {
      addEventListener("resize", measure);
      return () => removeEventListener("resize", measure);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

export function Workspace({ host, handrail, initialTab = "focus", onTab, refreshKey = 0, changeKey: pageChangeKey = 0, guideStore, onConnectHelper, brand, pages, footer, homeHref, guides, pasted = false }: Props) {
  const [tab, setTabState] = useState<Tab>(initialTab);
  const [page, setPage] = useState<PageModel | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<UserSettingsDoc>(() => loadLocalSettings());
  const [scrollTo, setScrollTo] = useState<string | null>(null);
  const [steps, setSteps] = useState<number | null>(null);
  const [sections, setSections] = useState<number | null>(null);
  const [drawer, setDrawer] = useState(false);
  const model = useLocalModel();
  // The agent bridge lives as long as the Workspace: requests are answered and proposals kept whichever tab is open.
  // A click the person accepted may change the page in place: read it again, as for any change the tab reports.
  const [agentClicks, setAgentClicks] = useState(0);
  const changeKey = pageChangeKey + agentClicks;
  const agent = useHandrail(handrail, host, useCallback(() => setAgentClicks((n) => n + 1), []));
  // Once the person opens Fill for this page, the guide stays mounted (hidden on other tabs), so its step and
  // answers survive a tab switch and the agent can read and move it from any tab. A new page starts closed again.
  const [wayfillHost, setWayfillHost] = useState<PageHost | null>(null);
  useEffect(() => { if (tab === "wayfill") setWayfillHost(host); }, [tab, host]);
  const keepWayfill = tab === "wayfill" || wayfillHost === host;

  // ---- the original page: hidden, beside, or full ------------------------------------------------------------------
  const wsRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const wsWidth = useWidth(wsRef);
  const compact = wsWidth > 0 && wsWidth <= COMPACT_MAX_WIDTH;
  // Beside needs the wide form; the sidebar then folds to its rail, so the main area is the workbench less the rail.
  const canBeside = !!host.originalPane && !compact && wsWidth - RAIL_WIDTH >= BESIDE_MIN_WIDTH;
  // The person's kept choice; without one, every view opens with the original beside wherever there is room for it:
  // the page as it was next to what Distill made of it.
  const [choice, setChoice] = useState<OriginalLayout | null>(() => readOriginal());
  const layout: OriginalLayout = choice ?? "beside";
  const [full, setFull] = useState(false);
  const [split, setSplit] = useState<number>(() => readSplit());
  const [dragging, setDragging] = useState(false);
  const mode: OriginalMode = full ? "full" : layout === "beside" && canBeside ? "beside" : "hide";
  const beside = mode === "beside";
  /** The sidebar is an icon rail while the original is beside (the drawer opens it in full). */
  const rail = beside;

  const chooseOriginal = useCallback((m: OriginalMode) => {
    if (m === "full") setFull(true);
    else {
      setFull(false);
      setChoice(m);
      writeOriginal(m);
    }
  }, []);
  /** The one "show me the original" action of the views: beside Distill when it fits, instead of it otherwise. A host
   *  without a pane (the extension) has nothing to show: the tab beside the panel is the original. */
  const showOriginal = useCallback(() => {
    if (!host.originalPane) return;
    if (canBeside) { setFull(false); setChoice("beside"); } else setFull(true);
  }, [canBeside, host]);
  useEffect(() => { void host.showOriginal(mode !== "hide"); }, [host, mode]);

  const setTab = useCallback((t: Tab) => { setTabState(t); onTab?.(t); }, [onTab]);
  useEffect(() => setTabState(initialTab), [initialTab]);
  // An old link or a typed #/.../handrail with no helper bridge would open an empty panel: read the page instead.
  const noAgentView = tab === "handrail" && handrail === undefined;
  useEffect(() => { if (noAgentView) setTab("focus"); }, [noAgentView, setTab]);
  /** Choosing a view always shows Distill again (the original stays beside it when it was). */
  const pick = useCallback((t: Tab) => { setFull(false); setDrawer(false); setTab(t); }, [setTab]);

  // ---- pointing at the source in the original: while it is beside, or always where the tab itself is beside -------
  const pointable = beside || (!host.originalPane && !!host.locate);
  const locate = useCallback((t: LocateTarget | null) => {
    if (pointable && host.locate) void host.locate(t).catch(() => undefined);
  }, [pointable, host]);
  // A new view or a new step starts at its top, so the header and the question are never scrolled away (the
  // document scrolls; in the narrow form the header is not sticky).
  const toTop = useCallback(() => {
    if (typeof window.scrollTo === "function" && window.scrollY > 0) window.scrollTo({ top: 0 });
  }, []);
  useEffect(() => { toTop(); }, [tab, toTop]);
  const stepFields = useRef<string[]>([]);
  const onStep = useCallback((ids: string[]) => {
    stepFields.current = ids;
    if (tab === "wayfill") toTop();
    if (pointable && tab === "wayfill") locate(ids.length ? { fieldIds: ids } : null);
  }, [pointable, tab, locate, toTop]);
  useEffect(() => {
    if (!pointable) return;
    locate(tab === "wayfill" && stepFields.current.length ? { fieldIds: stepFields.current } : null);
  }, [pointable, tab, locate]);
  const wasPointable = useRef(false);
  useEffect(() => {
    if (wasPointable.current && !pointable) void host.locate?.(null).catch(() => undefined);
    wasPointable.current = pointable;
  }, [pointable, host]);

  useEffect(() => {
    let live = true;
    setPage(null);
    setError(null);
    setSteps(null);
    setDrawer(false);
    host.getPage().then(
      (p) => { if (!live) return; setPage(p); setSections(keptSections(p)); },
      (e: unknown) => live && setError(e instanceof Error ? e.message : "Could not read this page."),
    );
    return () => { live = false; };
  }, [host, refreshKey]);

  // The page changed in place: read it again and show the new reading where the old one was, with no skeleton and no
  // reset. An identical reading changes nothing (no new AI call); a failed one keeps what is on screen.
  const seenChange = useRef(changeKey);
  useEffect(() => {
    if (seenChange.current === changeKey) return;
    seenChange.current = changeKey;
    let live = true;
    host.getPage().then(
      (p) => {
        if (!live) return;
        setPage((old) => (old && JSON.stringify(old) === JSON.stringify(p) ? old : p));
        setSections(keptSections(p));
        setError(null);
      },
      () => undefined,
    );
    return () => { live = false; };
  }, [host, changeKey]);

  // Settings: device copy first (instant), then the Firestore copy when there is one.
  useEffect(() => {
    if (!isFirebaseConfigured()) return;
    loadRemoteSettings().then((s) => s && setSettings(s)).catch(() => undefined);
  }, []);
  const changeSettings = (s: UserSettingsDoc) => { setSettings(s); void saveSettings(s).catch(() => undefined); };
  /** A linked Google account that already had Distill: its saved settings, when it has any. */
  const accountSwitched = useCallback(() => { loadRemoteSettings().then((s) => s && setSettings(s)).catch(() => undefined); }, []);

  // Realtime Remote Config: a change published in the console arrives without a reload. ai.ts reads inference_mode and
  // cloud_model on every run; the new layout is built again when the kinds it may use changed.
  const [recastRev, setRecastRev] = useState(0);
  useEffect(() => onRemoteConfigChange((keys) => {
    if (!keys.includes("recast_kinds")) return;
    forgetLayouts();
    setRecastRev((n) => n + 1);
  }), []);

  const waiting = handrail !== undefined && tab !== "handrail" ? agent.pending.length + agent.actions.length : 0;
  // A sub-line only when it tells something: a result ("6 steps"), or why a view has nothing ("No form on this page").
  const views: { id: Tab; label: string; sub?: string }[] = [
    { id: "focus", label: "Read" },
    {
      id: "wayfill", label: "Fill",
      sub: steps !== null ? (steps ? `${steps} ${steps === 1 ? "step" : "steps"}` : "No form on this page") : page && !page.formCount ? "No form on this page" : undefined,
    },
    {
      id: "recast", label: "Layout",
      sub: !settings.recastEnabled ? "Switched off" : sections !== null ? `${sections} ${sections === 1 ? "section" : "sections"}` : undefined,
    },
    ...(handrail !== undefined ? [{ id: "handrail" as Tab, label: "Agent", sub: agent.connected ? "Connected" : "Not connected" }] : []),
  ];

  // Keys 1-4 switch views, except while the person is typing in a field.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || inEditable(e.target)) return;
      const n = /^[1-9]$/.test(e.key) ? Number(e.key) : 0;
      const v = views[n - 1];
      if (!v) return;
      e.preventDefault();
      pick(v.id);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  // ---- the narrow drawer -----------------------------------------------------------------------------------------
  const sideId = useId();
  const menuRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const railRef = useRef<HTMLButtonElement>(null);
  // Focus goes back to the menu button that opened it: the top bar's (compact) or the rail's (beside).
  const closeDrawer = useCallback(() => {
    setDrawer(false);
    const top = menuRef.current;
    (top && top.offsetParent !== null ? top : railRef.current ?? top)?.focus();
  }, []);
  useEffect(() => {
    if (!drawer) return;
    closeRef.current?.focus();
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); closeDrawer(); } };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [drawer, closeDrawer]);

  // ---- the divider between the original and Distill --------------------------------------------------------------
  const changeSplit = (n: number) => { const v = clampSplit(n); setSplit(v); writeSplit(v); };
  const onDividerKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 10 : 2;
    const by: Record<string, number> = { ArrowLeft: -step, ArrowDown: -step, ArrowRight: step, ArrowUp: step };
    if (e.key in by) changeSplit(split + (by[e.key] as number));
    else if (e.key === "Home") changeSplit(SPLIT.min);
    else if (e.key === "End") changeSplit(SPLIT.max);
    else if (e.key === "Enter") changeSplit(SPLIT.start);
    else return;
    e.preventDefault();
  };
  const dragTo = (e: PointerEvent<HTMLDivElement>) => {
    const r = bodyRef.current?.getBoundingClientRect();
    if (r && r.width > 0) setSplit(clampSplit(((e.clientX - r.left) / r.width) * 100));
  };

  const focus = page ? (
    <FocusView page={page} settings={settings} onSettings={changeSettings} scrollToBlock={scrollTo}
      onLocate={pointable ? (id) => locate(id ? { blockId: id } : null) : undefined}
      onFill={page.formCount && steps !== 0 ? () => pick("wayfill") : undefined}
      onWhatToDo={pasted && !page.formCount && page.blocks.length > 0 && page.blocks.length <= ASK_MAX_BLOCKS && settings.recastEnabled ? () => pick("recast") : undefined} />
  ) : null;
  /** The page as written (no AI run of its own), under the new layout's one notice when its AI call failed. */
  const asWritten = page ? (
    <FocusView page={page} settings={settings} onSettings={changeSettings} scrollToBlock={scrollTo} asWritten
      onLocate={pointable ? (id) => locate(id ? { blockId: id } : null) : undefined} />
  ) : null;
  /** The views tablist: one tab stop; arrow keys, Home and End move to a view and open it. */
  const onTabsKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const at = views.findIndex((v) => v.id === tab);
    const to = e.key === "ArrowDown" || e.key === "ArrowRight" ? (at + 1) % views.length
      : e.key === "ArrowUp" || e.key === "ArrowLeft" ? (at - 1 + views.length) % views.length
        : e.key === "Home" ? 0 : e.key === "End" ? views.length - 1 : -1;
    const v = views[to];
    if (!v) return;
    e.preventDefault();
    pick(v.id);
    document.getElementById(`tab-${v.id}`)?.focus();
  };
  /** The page's language by name, only when it is not the reader's own (and is known). */
  const primary = (l: string) => l.split("-")[0]?.toLowerCase() ?? l;
  const pageLang = page && page.lang !== "und" && primary(page.lang) !== primary(settings.readerLang) ? languageName(page.lang) : null;
  const skip = (e: { preventDefault: () => void }) => { e.preventDefault(); panelRef.current?.focus(); };
  const brandMark = brand ?? <span className="ws-brand-word">Distill</span>;

  return (
    <div className="workspace" ref={wsRef} data-drawer={drawer ? "open" : undefined} data-rail={rail ? "" : undefined}>
      {/* The first stop: past the sidebar, straight to the view. Not a hash link: the hash is the app's router. */}
      <a className="ws-skip" href="#panel" onClick={skip}>Skip to the page</a>
      <div className="ws-frame">
        <aside className="ws-side" id={sideId} aria-label="Distill">
          <div className="ws-brandrow">
            <div className="ws-brand">{brandMark}</div>
            {/* The rail (the original is beside): the menu opens the sidebar in full over the page. */}
            <button type="button" className="ws-railmenu" ref={railRef} aria-label="Open the menu" aria-expanded={drawer} aria-controls={sideId} onClick={() => setDrawer(true)}>
              <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
            </button>
            <button type="button" className="ws-close" ref={closeRef} aria-label="Close the menu" onClick={closeDrawer}>
              <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </div>

          {pages && (
            <nav className="ws-sec ws-sec-pages" aria-label="Pages">
              <p className="ws-sec-h" aria-hidden="true">Pages</p>
              {pages}
            </nav>
          )}

          <nav className="ws-sec ws-sec-views" aria-label="Views">
            <p className="ws-sec-h" aria-hidden="true">Views</p>
            <div role="tablist" aria-orientation="vertical" aria-label="Views" className="ws-views" onKeyDown={onTabsKey}>
              {views.map((v, i) => (
                <button key={v.id} role="tab" type="button" id={`tab-${v.id}`} aria-selected={tab === v.id} aria-controls="panel"
                  tabIndex={tab === v.id ? 0 : -1} aria-keyshortcuts={String(i + 1)} title={rail ? (v.sub ? `${v.label}: ${v.sub}` : v.label) : undefined}
                  className="ws-navbtn" onClick={() => pick(v.id)}>
                  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">{ICONS[v.id]}</svg>
                  <span className="ws-two">
                    {v.label}
                    {v.id === "handrail" && waiting > 0
                      ? <span className="chip ws-badge" data-testid="agent-badge">{waiting} waiting</span>
                      : v.sub && <small>{v.sub}</small>}
                  </span>
                  {v.id === "handrail" && waiting > 0 && <span className="ws-railcount" aria-hidden="true">{waiting}</span>}
                </button>
              ))}
            </div>
          </nav>

          <div className="ws-sidefoot">
            <ModelRow model={model} />
            <WhereResults />
            <Settings settings={settings} onChange={changeSettings} onSwitched={accountSwitched} keys={views.length}>{footer}</Settings>
          </div>
        </aside>
        <div className="ws-scrim" aria-hidden="true" onClick={closeDrawer} />

        <main className="ws-main" id="ws-main">
          <div className="ws-mtop">
            <button type="button" className="ws-menu" ref={menuRef} aria-expanded={drawer} aria-controls={sideId} onClick={() => setDrawer(true)}>
              <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
              Menu
            </button>
            <div className="ws-brand">{brandMark}</div>
            {/* The page's name, once, in the top bar (the header row folds away in the compact form). */}
            <span className="ws-mtitle" aria-hidden="true" title={host.label()}>{host.label()}</span>
            {compact && host.originalPane && <OriginalToggle mode={mode} onChange={chooseOriginal} />}
          </div>
          {/* The narrow form (the extension's side panel): the views stay one click away in a strip; the drawer keeps
              the pages, the model and the settings. */}
          <nav className="ws-strip" aria-label="Views" data-testid="view-strip">
            {views.map((v) => (
              <button key={v.id} type="button" className="ws-stripbtn" aria-label={v.label} aria-current={tab === v.id ? "page" : undefined}
                title={v.sub ? `${v.label}: ${v.sub}` : v.label} onClick={() => pick(v.id)}>
                <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">{ICONS[v.id]}</svg>
                <span aria-hidden="true">{v.label}</span>
                {v.id === "handrail" && waiting > 0 && <span className="ws-stripcount" aria-hidden="true">{waiting}</span>}
              </button>
            ))}
          </nav>

          {/* One row: the way home, the page's name, its language when it is not the reader's, and the original. In the
              compact form the row folds away (the name is in the top bar, the original is the top bar's button); the
              heading stays for assistive technology. */}
          <header className="ws-head">
            <div className="ws-title">
              {homeHref && !compact && (
                <><a className="ws-home" href={homeHref}><span aria-hidden="true">‹</span> Home</a><span className="ws-sep" aria-hidden="true">/</span></>
              )}
              <h1>{host.label()}</h1>
              {pageLang && <span className="muted ws-meta ws-lang" title={`The page is in ${pageLang}`} data-testid="page-lang">{pageLang}</span>}
            </div>
            {/* The extension has no Original control: the tab beside the panel is the original, never changed. */}
            {host.originalPane && !compact && <OriginalControl mode={mode} canBeside={canBeside} onChange={chooseOriginal} />}
          </header>

          <ConfigNotice />

          <div className={dragging ? "ws-body dragging" : "ws-body"} ref={bodyRef} data-original={mode}
            style={beside ? { gridTemplateColumns: `minmax(0, ${split}fr) .75rem minmax(0, ${100 - split}fr)` } : undefined}>
            {host.originalPane && (
              // Always mounted in the same place, so the page (and what was typed into it) is never reloaded.
              <section className="ws-orig" id="ws-orig" aria-label="Original page" hidden={mode === "hide"}>
                <div className="ws-pane-head">
                  <span className="ws-pane-title">Original page{pageLang ? <span className="muted"> · {pageLang}</span> : null}</span>
                  {beside && <button type="button" className="btn btn-sm" title={ORIGINAL_LABELS.full.title} onClick={() => chooseOriginal("full")}>Only</button>}
                  <button type="button" className="btn btn-sm" onClick={() => chooseOriginal("hide")}>{beside ? "Hide" : "Back to Distill"}</button>
                </div>
                {host.originalPane(mode !== "hide")}
              </section>
            )}
            {beside && (
              <div className="ws-divider" role="separator" tabIndex={0} aria-orientation="vertical" aria-controls="ws-orig"
                aria-label="Width of the original page" aria-valuemin={SPLIT.min} aria-valuemax={SPLIT.max} aria-valuenow={split}
                aria-valuetext={`Original page ${split} percent of the width`} data-testid="split"
                onKeyDown={onDividerKey}
                onPointerDown={(e) => { e.currentTarget.setPointerCapture?.(e.pointerId); setDragging(true); e.preventDefault(); }}
                onPointerMove={(e) => { if (dragging) dragTo(e); }}
                onPointerUp={() => { if (dragging) { setDragging(false); writeSplit(split); } }}
                onPointerCancel={() => setDragging(false)}
                onDoubleClick={() => changeSplit(SPLIT.start)}>
                <span className="ws-grip" />
              </div>
            )}

            <div id="panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="ws-view" hidden={mode === "full"} tabIndex={-1} ref={panelRef}>
              {error && <p className="notice notice-warn" role="alert" data-testid="page-error">{error}</p>}
              {!page && !error && (
                <div className="ws-content">
                  <p role="status" className="muted ws-status">Reading the page...</p>
                  <div className="reading"><PageSkeleton /></div>
                </div>
              )}
              {waiting > 0 && (
                <p className="notice ws-waiting" role="status" data-testid="agent-waiting">
                  {agent.actions.length === 0
                    ? <>Your helper program suggested {waiting === 1 ? "an answer" : `${waiting} answers`}. Nothing is filled in until you accept.</>
                    : <>Your agent is asking you about {waiting === 1 ? "one thing" : `${waiting} things`}. Nothing is filled in or clicked until you accept.</>}{" "}
                  <button type="button" className="btn btn-quiet" onClick={() => pick("handrail")}>See suggestions</button>
                </p>
              )}
              {handrail !== undefined && <AgentWaiting />}
              {page && tab === "focus" && focus}
              {page && keepWayfill && (
                <div hidden={tab !== "wayfill"} data-testid="wayfill-pane">
                  <Wayfill host={host} settings={settings} model={model} onSteps={setSteps} onStep={onStep}
                    onShowOriginal={showOriginal} guideStore={guideStore} reloadKey={refreshKey} changeKey={changeKey} guides={guides} />
                </div>
              )}
              {page && tab === "recast" && (
                <Recast key={recastRev} page={page} enabled={settings.recastEnabled} fallback={focus} asWritten={asWritten} onSections={setSections}
                  onSource={(id) => {
                    if (pointable) locate({ blockId: id });
                    else { setScrollTo(id); setTab("focus"); }
                  }} />
              )}
              {tab === "handrail" && handrail !== undefined && (
                <div className="ws-pad">
                  {onConnectHelper && (
                    <div className="card" data-testid="handrail-connect">
                      <h2>Connect your helper program</h2>
                      <p>
                        A helper program on your computer can read this page and suggest answers. Chrome will ask whether
                        Distill may talk to programs on your computer. Nothing is filled in until you press Accept.
                      </p>
                      <button type="button" className="btn btn-primary" onClick={onConnectHelper}>Connect your helper program</button>
                    </div>
                  )}
                  <HandrailPanel state={agent} />
                </div>
              )}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

const ORIGINAL_LABELS: Record<OriginalMode, { label: string; title: string }> = {
  hide: { label: "Off", title: "Show only Distill" },
  beside: { label: "Beside", title: "Show the original page next to Distill" },
  full: { label: "Only", title: "Show the original page instead of Distill" },
};

/** Original page: Off · Beside · Only. A radio group, so arrow keys move between the choices. */
function OriginalControl({ mode, canBeside, onChange }: { mode: OriginalMode; canBeside: boolean; onChange: (m: OriginalMode) => void }) {
  const id = useId();
  const choices: OriginalMode[] = canBeside ? ["hide", "beside", "full"] : ["hide", "full"];
  return (
    <div className="ws-original" data-testid="original-control">
      <span className="ws-tool-label" id={`${id}-l`}>Original page</span>
      <div className="seg" role="radiogroup" aria-labelledby={`${id}-l`}>
        {choices.map((c) => (
          <label key={c} className={mode === c ? "on" : ""} title={ORIGINAL_LABELS[c].title}>
            <input type="radio" className="visually-hidden" name={`${id}-original`} value={c} checked={mode === c}
              onChange={() => onChange(c)} data-testid={`original-${c}`} />
            <span>{ORIGINAL_LABELS[c].label}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

/** The compact form's Original: one button in the top bar that shows the untouched original, and brings Distill back. */
function OriginalToggle({ mode, onChange }: { mode: OriginalMode; onChange: (m: OriginalMode) => void }) {
  const on = mode !== "hide";
  const words = on ? "Back to Distill" : "Show the original page";
  return (
    <button type="button" className="ws-origbtn" data-testid="original-control" aria-pressed={on} aria-label={words} title={words}
      onClick={() => onChange(on ? "hide" : "full")}>
      <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>
      <span aria-hidden="true">Original</span>
    </button>
  );
}

/**
 * The account line: anonymous on this device, or the linked Google account. Absent where there is no account at all
 * (the public build, Firebase absent, anonymous sign-in off). A failed link leaves the account as it was and says so.
 */
export function AccountLine({ onSwitched }: { onSwitched?: () => void }) {
  const [account, setAccount] = useState<AccountState>({ kind: "none" });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ words: string; warn: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    accountState().then((a) => { if (live) setAccount(a); }, () => undefined);
    return () => { live = false; };
  }, []);
  if (account.kind === "none") return null;
  const link = async () => {
    setBusy(true);
    setNote(null);
    try {
      const r = await linkGoogle();
      if (r.ok) {
        setAccount(r.account);
        if (linkSwitchedAccount(r)) { setNote({ words: LINK_WORDS.switched, warn: false }); onSwitched?.(); }
      } else setNote({ words: r.words, warn: true });
    } catch {
      setNote({ words: LINK_WORDS.other, warn: true });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="ws-account" data-testid="account">
      <p className="ws-row">
        <span>Account</span>
        <span data-testid="account-state">{account.kind === "google" ? account.email : "Anonymous, on this device"}</span>
      </p>
      {account.kind === "anonymous" && (
        <button type="button" className="btn btn-sm" onClick={() => void link()} disabled={busy} data-testid="account-link">
          {busy ? "Linking..." : "Link your Google account"}
        </button>
      )}
      {note && <p className={note.warn ? "notice notice-warn" : "notice"} role="status" data-testid="account-note">{note.words}</p>}
    </div>
  );
}

/** Settings, folded away until opened: the account, the reader's language (named in the summary), the new layout, the
 *  shell's own choices (the web app's light and dark), the view keys, and reset. */
function Settings({ settings, onChange, onSwitched, keys, children }: {
  settings: UserSettingsDoc; onChange: (s: UserSettingsDoc) => void; onSwitched?: () => void; keys: number; children?: ReactNode;
}) {
  const id = useId();
  const lang = LANGS.find(([code]) => code === settings.readerLang)?.[1] ?? settings.readerLang;
  return (
    <details className="ws-settings" data-testid="settings">
      <summary>Settings <span className="ws-settings-lang">· {lang}</span></summary>
      <section className="ws-settings-body" aria-label="Settings">
        <AccountLine onSwitched={onSwitched} />
        <div className="ws-row">
          <label htmlFor={`${id}-lang`}>I read in</label>
          <select id={`${id}-lang`} value={settings.readerLang} onChange={(e) => onChange({ ...settings, readerLang: e.target.value })}>
            {LANGS.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
        </div>
        <label className="choice">
          <input type="checkbox" checked={settings.recastEnabled} onChange={(e) => onChange({ ...settings, recastEnabled: e.target.checked })} />
          Offer the Layout view
        </label>
        {children && <div className="ws-footslot">{children}</div>}
        <p className="ws-keys">Keys 1 to {keys} switch views.</p>
        <button type="button" className="btn btn-quiet ws-reset" onClick={() => onChange(DEFAULT_SETTINGS)}>Reset settings</button>
      </section>
    </details>
  );
}
