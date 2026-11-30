// The caption strip, an extension page in a frame the content script puts at the bottom of the page (docs/caption.md).
// First sight (U-50): the mark, one sentence saying what Distill did, at most one fact chip (the rest fold into "+n
// more"), where it ran, at most ONE contextual action, then More and Original. The contextual action is offered, never
// started: Try again after a failed run, "Guide me in English" on a form in another language (owner D1, 2026-11-30: this
// replaces the 2026-11-21 rule that the strip suggests no next step; the button opens the side panel on Fill a form),
// Keep <language> while a translation shows, the form's next empty field, or Skip sponsor. Tours still start only when
// the person asks for one in More (Tours.tsx, r4-08). Plain is a switch in More (This page).
import { StrictMode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { LocalModelState } from "@distill/engine";
import { downloadLocalModel, isOnDeviceOnlyBuild, localModelState, ON_DEVICE_ONLY_NOTE } from "@distill/web/ai";
import { BRAND_DARK, BRAND_LIGHT } from "@distill/web/ui/theme/brand";
import "@fontsource-variable/atkinson-hyperlegible-next/wght.css";
import "@fontsource-variable/fredoka/wght.css";
import "./caption.css";
import { applyBinding } from "../../sidepanel/applyBinding";
import { deviceModelBlocked, offscreenModelState } from "../../offscreen/client";
import { isCaptionUpdate, type CleanReport } from "../../messages";
import { send, tabId } from "./send";
import { statusLine } from "./status";
import { CalmSection } from "./Calm";
import { ComfortSection } from "./Comfort";
import { ContactSection } from "./Contact";
import { FormCheckRow, FormCheckSection, ROW_MIN_FIELDS, useFormFields } from "./FormCheck";
import { readerLang, sourceChip, TranslateRow, useTranslate, wantsTranslation } from "./Translate";
import { contextual, isOriginalKey } from "./rowParts";
import { ClaimsSection, useClaims, withPageTasks } from "./Claims";
import { chipWithChecks, ChecksControls, useChecks } from "./ClaimCheck";
import { GistSection, useGist } from "./Gist";
import { plainChip, plainOffered, PlainSwitch, usePlain, withPlain } from "./Plain";
import { TablesLinksSection } from "./Tables";
import { RememberSection, useRemember } from "./Remember";
import { AskSection, useAskBlocker } from "./Ask";
import { BylineSection, useByline, withByline } from "./Byline";
import { ActionsSection, useActions, withActions } from "./Actions";
import { TermsSection, useTerms } from "./Terms";
import { DarkSection, stripDark, useDark, useDarkPageOn } from "./Dark";
import { ConsentSection } from "./Consent";
import { ProductSection } from "./Product";
import { VideoRow, VideoSection } from "./Video";
import { ToursSection, TourRow, useTours } from "./Tours";
import { useExplain } from "./Explain";
import { GuideButton } from "./Guide";
import { bodyHeight, More, SHEET_FULL, SHEET_HALF, usePhone, type Sheet } from "./More";
import { defaultPart, type Part } from "./parts";
import { MoreFoot, RemovedSection } from "./Removed";
import { KeepMarksSection } from "./KeepMarks";
import { FirstLine } from "./FirstLine";
import { chips as lineChips, sentence as lineSentence, spokenStatus } from "./lineParts";

/** The strip's look: the brand binding, dark or light by `stripDark` (U-27: the system's scheme AND the page's lightness),
 *  and `data-scheme` on the root for the strip-only roles (kit.css: the dark strip's near-neutral ground). */
function useTheme(pageDark: boolean | undefined, darkPageOn: boolean) {
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const bind = () => {
      const dark = stripDark(mq.matches, pageDark, darkPageOn);
      applyBinding(document.documentElement, dark ? BRAND_DARK : BRAND_LIGHT);
      document.documentElement.dataset.scheme = dark ? "dark" : "light";
    };
    bind();
    mq.addEventListener("change", bind);
    return () => mq.removeEventListener("change", bind);
  }, [pageDark, darkPageOn]);
}

/** Tells the page side how tall the strip is, so it sizes the frame and keeps the page's last lines clear of it. */
function useReportHeight(ref: React.RefObject<HTMLElement | null>, sheet: { share: number; drag: boolean } | null, win: React.MutableRefObject<number>, onWin: (w: number) => void) {
  // r5-08: on a phone More is a bottom sheet: it asks for its share of the window (half, full, where a finger holds it)
  // instead of its natural height, and fills the frame inside.
  const share = sheet?.share ?? null;
  const drag = sheet?.drag ?? false;
  useLayoutEffect(() => {
    if (share === null) return;
    void send<"distill:caption:size">({ type: "distill:caption:size", height: 0, sheet: share, drag }).then((r) => { win.current = r.win; onWin(r.win); }, () => undefined);
  }, [share, drag, win, onWin]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || share !== null) return;
    let last = 0;
    // The height the strip wants is its natural height: U-51, More's body counted at its one height even while the page
    // side has squeezed it. The page side clamps it (at most 45% of the window, 60% with More open); when it does, More's
    // own max height squeezes the body (the tab row, the footer and the row with More and Original always stay on screen).
    const measure = () => {
      const more = el.querySelector<HTMLElement>(".more");
      const body = more?.querySelector<HTMLElement>(".more-body");
      const want = Number(body?.dataset.want ?? 0);
      const squeezed = body && want ? Math.max(0, want - body.getBoundingClientRect().height) : 0;
      const natural = Math.ceil(el.getBoundingClientRect().height + squeezed);
      if (body) for (const c of Array.from(body.children)) ro.observe(c);
      const ask = natural * 2 + (more ? 1 : 0);
      if (ask === last) return;
      last = ask;
      void send<"distill:caption:size">({ type: "distill:caption:size", height: natural, ...(more ? { more: true } : {}) }).then(({ height, win: w }) => {
        win.current = w;
        onWin(w);
        if (!more?.isConnected) return;
        const over = natural - height;
        // r5-10: More's own box shrinks by what the strip has too much, measured as drawn (rounded up: a fraction of a
        // pixel cut off the row's foot cannot be seen, a line of the page under the row can).
        if (over > 0) more.style.setProperty("--more-max", `${Math.max(80, Math.ceil(more.getBoundingClientRect().height + squeezed - over))}px`);
        else more.style.removeProperty("--more-max");
      }, () => undefined);
    };
    const ro = new ResizeObserver(measure);
    // Only once the fonts are in: a height measured in the fallback font is a jump the page would see.
    let live = true;
    void document.fonts.ready.then(() => { if (live) ro.observe(el); });
    // The page side clamps the frame again when its window gets shorter: ask once more (one frame later, coalesced), so
    // the reply's window height sets More's body and its max height for the new window.
    let again = 0;
    const onFrameResize = () => {
      if (again) return;
      again = requestAnimationFrame(() => { again = 0; if (live) { last = 0; measure(); } });
    };
    addEventListener("resize", onFrameResize);
    return () => { live = false; ro.disconnect(); removeEventListener("resize", onFrameResize); cancelAnimationFrame(again); };
  }, [ref, share, onWin]);
}

/** U-60: the source chip's words on a phone's one row. */
const CHIP_SHORT: Record<string, string> = { "No AI used": "No AI", "On this device": "On device", "In the cloud": "Cloud", "Your agent": "Agent" };

function Caption() {
  const root = useRef<HTMLDivElement>(null);
  const phone = usePhone();
  const [sheet, setSheet] = useState<Sheet>({ size: "half", drag: null });
  const [asked, setAsked] = useState<Part | null>(null);
  const [section, setSection] = useState<string | null>(null);
  const win = useRef(0);
  const [winH, setWinH] = useState(0);
  const onWin = useCallback((w: number) => setWinH((h) => (h === w ? h : w)), []);
  const [report, setReport] = useState<CleanReport | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [original, setOriginal] = useState(false);
  const [more, setMore] = useState(false);
  const [model, setModel] = useState<LocalModelState | "checking">("checking");
  const [modelBlocked, setModelBlocked] = useState(false);
  const moreBtn = useRef<HTMLButtonElement>(null);
  const sheetOn = phone && more && report !== null && !original;
  useReportHeight(root, sheetOn ? { share: sheet.drag ?? (sheet.size === "full" ? SHEET_FULL : SHEET_HALF), drag: sheet.drag !== null } : null, win, onWin);
  // More closed: the next time it opens on the page's best part (U-04: nothing remembered), at its opening size on a phone.
  useEffect(() => { if (!more) { setAsked(null); setSection(null); setSheet({ size: "half", drag: null }); } }, [more]);
  const openPart = useCallback((p: Part, s?: string) => { setAsked(p); setSection(s ?? null); setMore(true); }, []);
  const chooseTab = useCallback((p: Part) => { setAsked(p); setSection(null); }, []);
  // Focus goes back to More once More is shut: after the render, since on a phone the row was hidden under the sheet.
  const refocusMore = useRef(false);
  const closeMore = useCallback(() => { refocusMore.current = true; setMore(false); }, []);
  useEffect(() => { if (!more && refocusMore.current) { refocusMore.current = false; moreBtn.current?.focus(); } }, [more]);
  const winHeight = useCallback(() => win.current || (sheet.size === "full" ? innerHeight / SHEET_FULL : innerHeight / SHEET_HALF), [sheet.size]);

  useEffect(() => {
    void send<"distill:caption:clean">({ type: "distill:caption:clean" }).then(setReport, (e: unknown) =>
      setProblem(e instanceof Error ? e.message : String(e)));
    // On a site that blocks the model in frames, the frame's own LanguageModel always says "unavailable": ask the
    // offscreen document, where Translate runs there (docs/caption.md, risk 1).
    const blocked = deviceModelBlocked();
    setModelBlocked(blocked);
    void (blocked ? offscreenModelState().catch((): LocalModelState => "unavailable") : localModelState()).then(setModel);
    // Stay clean (#3): the page side removed something new by itself.
    const onUpdate = (m: unknown) => { if (isCaptionUpdate(m) && m.tabId === tabId) setReport(m.report); };
    chrome.runtime.onMessage.addListener(onUpdate);
    return () => chrome.runtime.onMessage.removeListener(onUpdate);
  }, []);
  const translate = useTranslate(report);
  const claims = useClaims(report, translate.state);
  const gist = useGist(report, translate.state);
  const plain = usePlain(report, translate);
  // The web check (r2-02) lives here, not only in More: after consent the top claims are checked while More is shut.
  const checks = useChecks(claims.claims);
  const remember = useRemember(report, setReport, translate);
  // U-52: why Ask cannot run here, read once for the section and the footer's one line.
  const askBlocker = useAskBlocker(model);
  // Dark page (r3-06) turns on by itself in dark mode once chosen, More open or not.
  useDark(report);
  // U-27: the strip follows the page's lightness (Dark page counts while it shows; the original page has its own colours).
  const darkPageOn = useDarkPageOn();
  useTheme(report?.pageDark, darkPageOn && !original);
  // r3-07: prices and dates in your terms go in once Clean answered, More open or not.
  useTerms(report);
  // Round 3: who wrote this and when (r3-05), what this page asks of you (r3-09); both parts of the status line.
  const byline = useByline(report);
  const actions = useActions(report);
  // r5-02: a page with a real form opens More on To do when it asks things of the reader.
  const formFields = useFormFields(report);
  // Round 4: explain this word (r4-05) answers the page's Explain button, More open or not.
  useExplain(report);
  // Round 4: tours, started by hand only (r4-08).
  const tours = useTours(report, gist, claims);
  const touring = tours.run !== null;
  const endTour = tours.end;
  // A tour shows the page: More closes when one starts, and focus comes back to More when it ends.
  const wasTouring = useRef(false);
  useEffect(() => {
    if (touring) setMore(false);
    else if (wasTouring.current) moreBtn.current?.focus();
    wasTouring.current = touring;
  }, [touring]);


  const toggleOriginal = useCallback(async () => {
    const on = !original;
    // The original page shows nothing of Distill's: a tour that runs ends.
    if (on && touring) endTour();
    await send({ type: "distill:caption:original", on });
    setOriginal(on);
    setMore(false);
  }, [original, touring, endTour]);

  const restore = useCallback(async (id: string) => {
    setReport(await send<"distill:caption:restore">({ type: "distill:caption:restore", id }));
  }, []);

  const close = useCallback(() => { void send({ type: "distill:caption:close" }); }, []);

  const panelProblem = useCallback((e: unknown) => {
    setProblem(`The Distill panel could not open here (${e instanceof Error ? e.message : String(e)}).`);
  }, []);
  const openPanel = useCallback(async () => {
    try {
      await chrome.sidePanel.open({ tabId });
    } catch (e) {
      panelProblem(e);
    }
  }, [panelProblem]);

  // Esc ends a tour (so does the End key), else closes More, then shows the page as Distill made it again. U-67: O
  // toggles Original from anywhere in the strip (not while typing in a box).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (touring && (e.key === "Escape" || e.key === "End")) { e.preventDefault(); endTour(); return; }
      if (report && isOriginalKey(e, e.target as HTMLElement | null)) { e.preventDefault(); void toggleOriginal(); return; }
      if (e.key !== "Escape") return;
      if (more) closeMore(); else if (original) void toggleOriginal();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [more, original, toggleOriginal, touring, endTour, report, closeMore]);

  const status = problem ?? (!report ? "Cleaning the page..." : withActions(withByline(withPlain(statusLine(report, translate.state, claims.phase === "ready" ? claims.claims.length : 0), plain.state), byline), actions));

  const claimCount = claims.phase === "ready" ? claims.claims.length : 0;
  const lineIn = { report, problem, translate: translate.state, plain: plain.state, claims: claimCount, actions: actions?.length ?? 0, byline };
  const line = { sentence: lineSentence(lineIn), chips: lineChips(lineIn) };
  const chip = report ? chipWithChecks(withPageTasks(plainChip(sourceChip(translate.state), plain.state, translate.state.source), claims, gist), checks) : null;
  // U-67 (EF-27): what a screen reader hears is ONE line built from what the eye reads (sentence, facts, source).
  const spoken = spokenStatus(line.sentence, line.chips, chip?.text);

  // U-50: the one contextual action, then what it leaves for More's This page (the translation's toggle, Plain).
  const t = translate.state;
  const reader = readerLang();
  const isForm = !!report && (report.kind === "form" || formFields >= ROW_MIN_FIELDS);
  const translationShown = t.phase === "done" || (!!t.held && t.phase === "idle");
  const which = contextual({ failedRetry: t.phase === "failed" && !!translate.retry, form: isForm, foreign: !!report && wantsTranslation(report, reader), translationShown });
  const action = report && (
    which === "retry" || which === "keep" ? <TranslateRow report={report} translate={translate} />
      : which === "guide" ? <GuideButton reader={reader} onError={panelProblem} />
      : which === "form" ? <FormCheckRow report={report} />
      : <VideoRow report={report} />
  );
  const viewToggle = report && translationShown && which !== "keep" ? <TranslateRow report={report} translate={translate} /> : null;
  const showView = !!report && (!!viewToggle || plainOffered(report, plain, translate));
  const originalTitle = "Show the untouched original page (O)";

  return (
    <div className="cap" ref={root} data-testid="caption" data-sheet={sheetOn ? "" : undefined}>
      <div className="cap-in">
        {original ? (
          <div className="row" data-testid="cap-row">
            <img className="mark" src="icons/icon-32.png" alt="Distill" />
            <span className="status" role="status">Showing the original page</span>
            <span className="sp" />
            <button type="button" className="btn primary" onClick={() => void toggleOriginal()} data-testid="cap-back"
              title="Back to Distill (O)" aria-keyshortcuts="o">Back to Distill</button>
          </div>
        ) : touring ? (
          <div className="row" data-testid="cap-row">
            <img className="mark" src="icons/icon-32.png" alt="Distill" />
            <TourRow tours={tours} />
            <button type="button" className="btn" onClick={() => void toggleOriginal()} data-testid="cap-original" title={originalTitle} aria-keyshortcuts="o">Original</button>
          </div>
        ) : (
          <div className="row" data-testid="cap-row">
            <img className="mark" src="icons/icon-32.png" alt="Distill" />
            {/* The strip's status: the live region says ONE line (U-67, spokenStatus). The full status text (status.ts)
                stays beside it, unseen and not read out, as the line's title and what the e2e specs read. */}
            <span className="status vh" role="status" data-testid="cap-spoken" aria-describedby="cap-keys">{spoken}</span>
            <span className="status vh" aria-hidden="true" data-testid="cap-status" title={status}>{status}</span>
            <span className="vh" id="cap-keys">Press O for the original page.</span>
            <FirstLine sentence={line.sentence} chips={line.chips} full={status} open={openPart} wrap={!!problem && !report} />
            {/* U-60: on a phone the chip says it in fewer letters (data-short, drawn by CSS); its words stay the same. */}
            {chip && <span className="chip" data-src={chip.src} title={chip.title} data-testid="cap-chip" data-short={CHIP_SHORT[chip.text] ?? chip.text}
              {...chip.data}><span className="chip-t">{chip.text}</span></span>}
            <span className="sp" />
            {!phone && action}
            <button type="button" className="btn more-btn" ref={moreBtn} aria-expanded={more} aria-controls="cap-more" disabled={!report}
              onClick={() => setMore((m) => !m)} data-testid="cap-more-btn">More <span className="car" aria-hidden="true">{more ? "▾" : "▴"}</span></button>
            {!sheetOn && <button type="button" className="btn" onClick={() => void toggleOriginal()} disabled={!report} data-testid="cap-original"
              title={originalTitle} aria-keyshortcuts="o">Original</button>}
            {problem && !report && <button type="button" className="btn" onClick={close}>Close</button>}
          </div>
        )}
        {/* U-09: More after the row in the DOM (drawn above it by `order`), so Tab from the row goes on into More
            instead of leaving the strip for the page. */}
        {more && report && (
          <More asked={asked} setAsked={chooseTab} section={section} phone={phone} sheet={sheet} setSheet={setSheet} close={closeMore} win={winHeight}
            body={bodyHeight(winH)}
            preferred={defaultPart({ claims: claimCount, claimsComing: claims.phase === "finding" || claims.phase === "idle", article: report.kind === "article",
              actions: actions?.length ?? 0, actionsComing: actions === null, formOrLetter: report.kind === "form" || report.kind === "letter" || formFields >= ROW_MIN_FIELDS })}
            counts={{ check: claimCount, do: actions?.length ?? 0, changes: report.items.length - report.restored.length }}
            acts={phone ? <div className="sheet-acts" data-testid="cap-sheet-acts">{action}</div> : undefined}
            original={sheetOn ? <button type="button" className="btn sheet-original" onClick={() => void toggleOriginal()} data-testid="cap-original"
              title={originalTitle} aria-keyshortcuts="o">Original</button> : undefined}
            foot={<MoreFoot model={model} modelBlocked={modelBlocked} openPanel={() => void openPanel()} close={close} askBlocker={askBlocker}
              onDeviceOnly={isOnDeviceOnlyBuild() ? ON_DEVICE_ONLY_NOTE : null}
              download={() => { setModel("downloading"); void downloadLocalModel(() => undefined).finally(() => void localModelState().then(setModel)); }} />}
            parts={{
              page: <>
                <AskSection report={report} setReport={setReport} blocker={askBlocker} onAnswer={phone ? () => setSheet({ size: "full", drag: null }) : undefined} />
                {showView && (
                  <section className="k-section view" aria-label="How the page reads" data-testid="cap-view">
                    <PlainSwitch report={report} plain={plain} translate={translate} />
                    {viewToggle}
                  </section>
                )}
                <GistSection report={report} gist={gist} />
                <ProductSection report={report} setReport={setReport} />
                <VideoSection report={report} setReport={setReport} />
                <BylineSection report={report} setReport={setReport} />
              </>,
              do: <>
                <ActionsSection report={report} setReport={setReport} showOriginal={toggleOriginal} />
                <ContactSection report={report} actions={actions} />
                <FormCheckSection report={report} />
                <ToursSection report={report} setReport={setReport} tours={tours} />
              </>,
              check: <>
                {/* U-63: the consent question once, above the list */}
                <ChecksControls checks={checks} claims={claims.claims} />
                <ClaimsSection report={report} claims={claims} />
              </>,
              changes: <>
                <RemovedSection report={report} restore={(id) => void restore(id)} />
                <div className="set-list" role="group" aria-label="Settings for this page" data-testid="cap-settings">
                  <ComfortSection report={report} setReport={setReport} />
                  <DarkSection report={report} setReport={setReport} />
                  <TermsSection report={report} setReport={setReport} />
                  <TablesLinksSection report={report} setReport={setReport} />
                  <ConsentSection report={report} setReport={setReport} />
                  <CalmSection report={report} setReport={setReport} />
                  <RememberSection report={report} remember={remember} />
                  <KeepMarksSection />
                  <p className="set-foot">Kept on this device.</p>
                </div>
              </>,
            }} />
        )}
      </div>
    </div>
  );
}

if (!Number.isInteger(tabId)) {
  document.body.textContent = "Distill: this strip belongs on a page.";
} else {
  createRoot(document.getElementById("root") as HTMLElement).render(<StrictMode><Caption /></StrictMode>);
}
