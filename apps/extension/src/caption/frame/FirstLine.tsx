// Round 5, r5-03: the first line the eye reads, a short sentence plus chips (lineParts.ts). A screen reader hears the
// same line as one sentence (U-67: cap-spoken, spokenStatus); the full status text stays in cap-status (unseen, not read
// out, what the e2e specs read), and the visible line carries it in its title. U-50: one chip at most (none on a phone, U-60); the rest fold into
// one "+n more" chip, measured, never cut. U-64: a failed run's sentence has the kit's alert icon before it.
import { useLayoutEffect, useRef, useState } from "react";
import "./more.css";
import { Icon } from "./kit";
import { fit, type FactChip, type LineFit, type Sentence } from "./lineParts";
import type { Part } from "./parts";

/** The room the line has: the row's width less what else shares its line: the mark and the AI chip always (they come
 *  before the spacer), and the buttons after the spacer unless the spacer breaks the row in two (a phone). Read from
 *  the DOM order, not from where things sit now, so a chip pushed to a line of its own is still counted. */
function roomFor(line: HTMLElement): number {
  const row = line.parentElement;
  if (!row) return line.clientWidth;
  const cs = getComputedStyle(row);
  const gap = parseFloat(cs.columnGap) || 0;
  const inner = row.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  let used = 0;
  let others = 0;
  let afterBreak = false;
  for (const el of Array.from(row.children) as HTMLElement[]) {
    // The spacer takes a gap of its own while it sits in the line (squeezed to 0 px it still has one beside it), so
    // it is counted as one more piece; breaking the row in two (a phone) it is not in this line at all.
    if (el.classList.contains("sp")) { afterBreak = el.getBoundingClientRect().width >= inner - 1; if (!afterBreak) others++; continue; }
    if (afterBreak || el === line || el.classList.contains("fl-measure") || el.classList.contains("vh")) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0) continue;
    used += r.width; others++;
  }
  return Math.floor(inner - used - gap * others);
}

export function FirstLine(props: { sentence: Sentence; chips: FactChip[]; full: string; open: (part: Part, section?: string) => void; wrap?: boolean }) {
  const line = useRef<HTMLSpanElement>(null);
  const measure = useRef<HTMLSpanElement>(null);
  const [layout, setLayout] = useState<LineFit>({ short: false, shown: Math.min(1, props.chips.length) });
  const key = `${props.sentence.long}|${props.sentence.short}|${props.chips.map((c) => c.text).join("|")}`;

  useLayoutEffect(() => {
    const el = line.current;
    const m = measure.current;
    if (!el || !m) return;
    const run = () => {
      const w = (sel: string) => Math.ceil((m.querySelector<HTMLElement>(sel)?.getBoundingClientRect().width) ?? 0);
      const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
      const chipW = Array.from(m.querySelectorAll<HTMLElement>(".fl-m-chip")).map((c) => Math.ceil(c.getBoundingClientRect().width));
      const phone = matchMedia("(max-width: 560px)").matches;
      const icon = el.querySelector<SVGElement>(".k-icon");
      const iconW = icon ? Math.ceil(icon.getBoundingClientRect().width) + gap : 0;
      const next = fit(roomFor(el) - iconW, { long: w(".fl-m-long"), short: w(".fl-m-short"), chips: chipW, plus: w(".fl-m-plus"), gap }, phone);
      setLayout((l) => (l.short === next.short && l.shown === next.shown && l.plus === next.plus && l.bare === next.bare ? l : next));
    };
    run();
    const ro = new ResizeObserver(run);
    const row = el.parentElement;
    if (row) { ro.observe(row); for (const c of Array.from(row.children)) if (c !== el) ro.observe(c); }
    void document.fonts.ready.then(run);
    return () => ro.disconnect();
  }, [key]);

  const shown = props.chips.slice(0, layout.shown);
  const folded = layout.plus === false ? [] : props.chips.slice(layout.shown);
  return (
    <>
      <span className="first-line" ref={line} title={props.full} data-testid="cap-line" data-short={layout.short ? "" : undefined}
        data-wrap={props.wrap ? "" : undefined} data-failed={props.sentence.failed ? "" : undefined}>
        {props.sentence.failed && <Icon kind="alert" />}
        <span className="fl-sentence" aria-hidden="true" data-testid="cap-sentence" hidden={layout.bare}>{layout.short ? props.sentence.short : props.sentence.long}</span>
        {shown.map((c) => (
          <button key={c.id} type="button" className="fact" data-testid="cap-fact" data-fact={c.id} data-part={c.part} title={c.title}
            onClick={() => props.open(c.part, c.section)}><span className="fact-in">{c.text}</span></button>
        ))}
        {folded.length > 0 && (
          <button type="button" className="fact fact-more" data-testid="cap-fact-more" data-part={folded[0]?.part}
            title={folded.map((c) => c.text).join(", ")} aria-describedby="cap-fact-more-what"
            onClick={() => props.open(folded[0]?.part ?? "page", folded[0]?.section)}><span className="fact-in">+{folded.length} more</span></button>
        )}
      </span>
      {/* r5-10: the +n chip's name is what it shows ("+3 more"); what it holds is its description, read after the name. */}
      {folded.length > 0 && <span className="vh" id="cap-fact-more-what">{folded.map((c) => c.text).join(", ")}. Opens More.</span>}
      {/* The same pieces, unseen, to measure them (fonts and sizes as drawn). */}
      <span className="fl-measure" ref={measure} aria-hidden="true">
        <span className="fl-sentence fl-m-long">{props.sentence.long}</span>
        <span className="fl-sentence fl-m-short">{props.sentence.short}</span>
        {props.chips.map((c) => <span key={c.id} className="fact fl-m-chip"><span className="fact-in">{c.text}</span></span>)}
        <span className="fact fl-m-plus"><span className="fact-in">+{props.chips.length} more</span></span>
      </span>
    </>
  );
}
