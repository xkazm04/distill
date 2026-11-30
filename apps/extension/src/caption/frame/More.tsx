// Round 5, r5-02 and r5-08: More in parts behind one small tab row, and on a phone a bottom sheet with a handle. Only
// parts with something in them get a tab: every part is rendered (the hidden ones with `hidden`), and a part whose
// panel holds no section has none. Which part opens: parts.ts.
// U-51 (owner D2): four parts; the body has ONE height, min(45% of the window, 360 px), and scrolls inside, so the tab
// row never moves and no part scrolls through blank space (the tallest-so-far freeze is gone). A slim footer, the same
// on every tab, holds the model state, Open side panel and Close Distill (`foot`). U-61: on a phone the sheet's chrome
// is a grip, Original and a 44 px close icon; the strip's own row hides while the sheet is open. U-65: a chip opens its
// own section (scrolled to, washed 1.5 s), and the tab row fades at its end while it scrolls.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import "./more.css";
import { nextTab, pickPart, PART_LABEL, PARTS, type Part } from "./parts";

// ---- the phone sheet (r5-08) -----------------------------------------------------------------------------------------

/** The strip's own width (the frame spans the window) is a phone's. */
export const PHONE_QUERY = "(max-width: 560px)";
/** U-61: the sheet opens at two thirds of the screen (it was half: one claim line showed). */
export const SHEET_HALF = 0.66;
export const SHEET_FULL = 0.92;
/** Let go above this share: full; below SNAP_CLOSE: closed; between: the opening size. */
const SNAP_FULL = 0.8;
const SNAP_CLOSE = 0.3;
/** U-51: More's body is this tall at most (px), and never more than BODY_SHARE of the window. */
export const BODY_MAX = 360;
export const BODY_SHARE = 0.45;

/** The body's one height for a window `win` px tall (0: not known yet). */
export function bodyHeight(win: number): number {
  return win > 0 ? Math.min(BODY_MAX, Math.round(win * BODY_SHARE)) : BODY_MAX;
}

export function usePhone(): boolean {
  const [phone, setPhone] = useState(() => matchMedia(PHONE_QUERY).matches);
  useEffect(() => {
    const mq = matchMedia(PHONE_QUERY);
    const on = () => setPhone(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return phone;
}

/** Where a let-go sheet settles. */
export function snap(share: number): "full" | "half" | "closed" {
  return share >= SNAP_FULL ? "full" : share < SNAP_CLOSE ? "closed" : "half";
}

export interface Sheet {
  size: "half" | "full";
  /** The share a finger holds it at, while it drags. */
  drag: number | null;
}

/** The handle: drag it (pointer events) up to full or down to close; press it, or use the arrow keys. U-61: beside it
 *  Original (the row is hidden while the sheet is open) and a 44 px close icon. */
function SheetBar(props: { sheet: Sheet; setSheet: (s: Sheet) => void; close: () => void; win: () => number; original?: ReactNode }) {
  const { sheet, setSheet, close } = props;
  const grab = useRef<{ id: number; offset: number; moved: boolean; share: number } | null>(null);
  const frame = useRef(0);
  const full = sheet.size === "full";

  const onDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    // The frame's bottom is the window's: the finger's distance from it, plus where on the sheet it took hold, is the
    // sheet's height, whatever the frame's height is while it catches up.
    grab.current = { id: e.pointerId, offset: e.clientY, moved: false, share: full ? SHEET_FULL : SHEET_HALF };
  };
  const onMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const g = grab.current;
    if (!g || g.id !== e.pointerId) return;
    const height = innerHeight - e.clientY + g.offset;
    const share = Math.max(0.08, Math.min(SHEET_FULL, height / Math.max(1, props.win())));
    if (!g.moved && Math.abs(share - g.share) * props.win() < 6) return;
    g.moved = true;
    g.share = share;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => setSheet({ size: sheet.size, drag: share }));
  };
  const onUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const g = grab.current;
    if (!g || g.id !== e.pointerId) return;
    grab.current = null;
    cancelAnimationFrame(frame.current);
    if (!g.moved) return; // a tap: the click that follows toggles
    e.preventDefault();
    suppress.current = true;
    const to = snap(g.share);
    if (to === "closed") { setSheet({ size: "half", drag: null }); close(); } else setSheet({ size: to, drag: null });
  };
  const suppress = useRef(false);
  const onClick = () => {
    if (suppress.current) { suppress.current = false; return; }
    setSheet({ size: full ? "half" : "full", drag: null });
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowUp") { e.preventDefault(); setSheet({ size: "full", drag: null }); }
    if (e.key === "ArrowDown") { e.preventDefault(); if (full) setSheet({ size: "half", drag: null }); else close(); }
  };

  return (
    <div className="sheet-bar" data-testid="cap-sheet-bar" data-size={sheet.size}>
      {props.original}
      <button type="button" className="sheet-grip" data-testid="cap-sheet-grip" onPointerDown={onDown} onPointerMove={onMove}
        onPointerUp={onUp} onPointerCancel={onUp} onClick={onClick} onKeyDown={onKey} aria-expanded={full}
        aria-label={full ? "Make More smaller (drag down to close)" : "Make More full screen (drag up, or down to close)"}>
        <span className="sheet-handle" aria-hidden="true" />
      </button>
      <button type="button" className="btn quiet sheet-close" data-testid="cap-sheet-close" onClick={close} aria-label="Close More">
        <svg className="k-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor"
          strokeWidth="1.5" strokeLinecap="round"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9" /></svg>
      </button>
    </div>
  );
}

// ---- the parts and their tabs (r5-02) ----------------------------------------------------------------------------

export interface MoreProps {
  parts: Record<Part, ReactNode>;
  /** The part asked for (a chip, a tab), or null: open on the default part. */
  asked: Part | null;
  setAsked: (p: Part) => void;
  /** U-65: the section a chip asked for (its data-testid): scrolled into view and washed a moment once shown. */
  section?: string | null;
  /** The part with the most to say on this page (parts.ts defaultPart). */
  preferred: Part;
  counts?: Partial<Record<Part, number>>;
  phone: boolean;
  sheet: Sheet;
  setSheet: (s: Sheet) => void;
  close: () => void;
  win: () => number;
  /** U-51: the body's one height (px), from the window's (bodyHeight). */
  body?: number;
  /** U-51: the footer, the same on every tab (the model state, Open side panel, Close Distill). */
  foot?: ReactNode;
  /** On a phone: the row's contextual action, moved into the sheet. */
  acts?: ReactNode;
  /** U-61: Original, in the sheet's bar on a phone (the strip's row is hidden while the sheet is open). */
  original?: ReactNode;
  /** The part showing now (null when More closes), for the page side (U-53/U-57: marks only while their list shows). */
  onPart?: (p: Part | null) => void;
}

/** How long a section a chip opened stays washed (U-65). */
const FLASH_MS = 1500;

export function More(props: MoreProps) {
  const panels = useRef<Partial<Record<Part, HTMLDivElement | null>>>({});
  const tabs = useRef<Partial<Record<Part, HTMLButtonElement | null>>>({});
  const tabRow = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [measured, setFilled] = useState<Part[] | null>(null);
  const filled = measured ?? ["changes"];
  const { asked, setAsked, preferred, onPart } = props;

  // Which panels hold a section: now, and whenever a section comes or goes (an AI answer arriving).
  useLayoutEffect(() => {
    const read = () => {
      const next = PARTS.filter((p) => (panels.current[p]?.childElementCount ?? 0) > 0);
      setFilled((f) => (f && f.join() === next.join() ? f : next));
    };
    read();
    const mo = new MutationObserver(read);
    for (const p of PARTS) { const el = panels.current[p]; if (el) mo.observe(el, { childList: true }); }
    return () => mo.disconnect();
  }, []);

  // Until the person (or a chip) asks for a part, the part follows what the page holds: a part that fills in a moment
  // later (the product facts, read after Clean) is shown once it has something, if it is the one with the most to say.
  // A part the person chose stays chosen while its sections re-render (one may be empty for a moment, e.g. while an
  // answer is replaced): it falls back only when it never held anything.
  const everFilled = useRef(new Set<Part>());
  for (const p of filled) everFilled.current.add(p);
  const active = asked && everFilled.current.has(asked) ? asked : pickPart(filled, preferred);

  // The page side hears which part shows (U-53/U-57: the claim marks only while Check shows), and null when More shuts.
  useEffect(() => { if (measured) onPart?.(active); }, [measured, active, onPart]);
  useEffect(() => () => onPart?.(null), [onPart]);

  // U-09: focus goes into More when it opens, on the part's tab (arrows from there; Tab into the part), so a keyboard
  // user does not cross the host page to reach what they just opened. Once, when the tabs are known; Esc or More's
  // button gives it back to More (main.tsx).
  const focusedOnce = useRef(false);
  useEffect(() => {
    if (focusedOnce.current || !measured) return;
    focusedOnce.current = true;
    tabs.current[active]?.focus({ preventScroll: true });
  }, [measured, active]);

  const choose = useCallback((p: Part, focus = false) => {
    setAsked(p);
    if (focus) tabs.current[p]?.focus();
    body.current?.scrollTo({ top: 0 });
  }, [setAsked]);

  const onKey = (e: React.KeyboardEvent) => {
    const to = nextTab(filled, active, e.key);
    if (!to) return;
    e.preventDefault();
    choose(to, true);
  };

  // U-65: the section a chip asked for, scrolled into view inside the body and washed a moment, once its part shows.
  const { section } = props;
  // Once per ask: the section may come a moment after its part (read after Clean), so it is waited for a little.
  const flashed = useRef<string | null>(null);
  useEffect(() => { if (!section) flashed.current = null; }, [section]);
  useEffect(() => {
    const panel = panels.current[active];
    if (!section || !measured || !panel || flashed.current === section) return;
    // The wash always goes after FLASH_MS (its timer is not tied to this effect, which re-runs as parts fill in).
    const go = (): boolean => {
      const el = panel.querySelector<HTMLElement>(`[data-testid="${section}"]`);
      if (!el) return false;
      flashed.current = section;
      el.scrollIntoView?.({ block: "nearest" });
      el.classList.add("k-flash");
      setTimeout(() => el.classList.remove("k-flash"), FLASH_MS);
      return true;
    };
    if (go()) return;
    const mo = new MutationObserver(() => { if (go()) mo.disconnect(); });
    mo.observe(panel, { childList: true, subtree: true });
    const stop = setTimeout(() => mo.disconnect(), 3000);
    return () => { mo.disconnect(); clearTimeout(stop); };
  }, [section, measured, active]);

  // U-65 (EF-23): the tab row fades at its end while there is more of it to scroll to.
  useLayoutEffect(() => {
    const row = tabRow.current;
    if (!row) return;
    const read = () => {
      const more = row.scrollWidth - row.clientWidth - row.scrollLeft > 1;
      if (more) row.dataset.more = ""; else delete row.dataset.more;
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(row);
    row.addEventListener("scroll", read, { passive: true });
    return () => { ro.disconnect(); row.removeEventListener("scroll", read); };
  }, [filled.length]);

  const sheetOn = props.phone;
  return (
    <section className="more" id="cap-more" aria-label="More" data-testid="cap-more" data-part={active}
      data-sheet={sheetOn ? (props.sheet.drag !== null ? "drag" : props.sheet.size) : undefined}>
      {sheetOn && <SheetBar sheet={props.sheet} setSheet={props.setSheet} close={props.close} win={props.win} original={props.original} />}
      {sheetOn && props.acts}
      <div className="more-tabs" role="tablist" aria-label="Parts of More" data-testid="cap-tabs" onKeyDown={onKey} ref={tabRow}>
        {filled.map((p) => {
          const n = props.counts?.[p];
          return (
            <button key={p} type="button" role="tab" id={`cap-tab-${p}`} aria-controls={`cap-part-${p}`} aria-selected={p === active}
              tabIndex={p === active ? 0 : -1} className="more-tab" data-testid={`cap-tab-${p}`} ref={(el) => { tabs.current[p] = el; }}
              onClick={() => choose(p)}>
              <span className="tab-long">{PART_LABEL[p].long}</span><span className="tab-short">{PART_LABEL[p].short}</span>
              {n !== undefined && n > 0 && <span className="k-count"><span className="vh"> (</span>{n}<span className="vh">)</span></span>}
            </button>
          );
        })}
      </div>
      <div className="more-body" ref={body} data-testid="cap-more-body" data-want={sheetOn ? undefined : props.body ?? BODY_MAX}
        style={sheetOn ? undefined : { ["--more-body" as string]: `${props.body ?? BODY_MAX}px` }}>
        {PARTS.map((p) => (
          <div key={p} role="tabpanel" id={`cap-part-${p}`} aria-labelledby={filled.includes(p) ? `cap-tab-${p}` : undefined}
            hidden={p !== active} className={`more-part part-${p}`} data-testid={`cap-part-${p}`} ref={(el) => { panels.current[p] = el; }}>
            {props.parts[p]}
          </div>
        ))}
      </div>
      {props.foot && <div className="more-foot" data-testid="cap-more-foot">{props.foot}</div>}
    </section>
  );
}
