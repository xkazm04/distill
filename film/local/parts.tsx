// Shared pieces for Distill's film heroes: timing helpers, the paper ground, line icons that draw themselves,
// device outlines, text bars, boxes and arrows. Frame-pure: every value is a function of the frame and props.
import type { CSSProperties, ReactNode } from 'react';
import { AbsoluteFill } from 'remotion';
import { alpha, msToFrames, type Style } from '@film/kit';

/** Fixed brand constants (the app's own palette, apps/web/src/ui/theme/brand.ts). */
export const BRAND = { butter: '#FFE66B', cloud: '#B0145F', device: '#11694A', night: '#26112F', card: '#FFFFFF' } as const;

/** ms (from the moment's start) -> frames. */
export const fr = (ms: unknown, fallback = 0): number => msToFrames(typeof ms === 'number' && Number.isFinite(ms) ? ms : fallback);

/** Cue list from props (ms), else the defaults measured from the narration. */
export const cuesOf = (v: unknown, fallback: number[]): number[] =>
  Array.isArray(v) && v.every((x) => typeof x === 'number') ? (v as number[]) : fallback;

/** Rise-and-fade entrance: 0..1 progress -> style. */
export const rise = (p: number, px = 28): CSSProperties => ({ opacity: Math.min(1, p * 1.4), transform: `translateY(${(1 - p) * px}px)` });

/** The paper ground with a faint dot grid, so a hero is never a flat sheet. */
export function Paper({ s }: { s: Style }) {
  const dot = alpha(s.fg, 0.07);
  return (
    <AbsoluteFill style={{ background: s.bg }}>
      <AbsoluteFill style={{ backgroundImage: `radial-gradient(${dot} 1.6px, transparent 1.7px)`, backgroundSize: '40px 40px' }} />
    </AbsoluteFill>
  );
}

/** Top-left chapter tag in spaced caps with a rule that draws. */
export function Tag({ s, p, children }: { s: Style; p: number; children: ReactNode }) {
  return (
    <div style={{ position: 'absolute', left: 120, top: 84, display: 'flex', alignItems: 'center', gap: 20, ...rise(p, 12) }}>
      <span style={{ width: 56 * p, height: 4, background: s.accent, borderRadius: 2 }} />
      <span style={{ fontFamily: s.body, fontWeight: 600, fontSize: 26, letterSpacing: '0.18em', textTransform: 'uppercase', color: s.fg }}>{children}</span>
    </div>
  );
}

export type IconName = 'page' | 'translate' | 'form' | 'search' | 'layout' | 'letter' | 'camera' | 'chip' | 'cloud' | 'shield' | 'dial' | 'lock' | 'book' | 'person' | 'check' | 'globe' | 'extension' | 'browser' | 'android';

/** Line icons on a 64-unit grid; `p` 0..1 draws the strokes. */
export function Icon({ name, size, p = 1, color, width = 3.6 }: { name: IconName; size: number; p?: number; color: string; width?: number }) {
  const dash = { strokeDasharray: 1, strokeDashoffset: 1 - Math.max(0, Math.min(1, p)) };
  const st = { fill: 'none', stroke: color, strokeWidth: width, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, ...dash };
  const P = (d: string, k?: string) => <path key={k ?? d} d={d} pathLength={1} style={st} />;
  const C = (cx: number, cy: number, r: number, k: string) => <circle key={k} cx={cx} cy={cy} r={r} pathLength={1} style={st} />;
  const R = (x: number, y: number, w: number, h: number, rx: number, k: string) => <rect key={k} x={x} y={y} width={w} height={h} rx={rx} pathLength={1} style={st} />;
  const parts: Record<IconName, ReactNode[]> = {
    page: [P('M16 8 H40 L50 18 V56 H16 Z'), P('M40 8 V18 H50'), P('M23 28 H43'), P('M23 36 H43'), P('M23 44 H36')],
    translate: [P('M8 14 H32'), P('M20 8 V14'), P('M14 14 Q18 30 30 36'), P('M28 14 Q24 30 10 38'), P('M34 56 L44 30 L54 56'), P('M38 47 H50')],
    form: [R(12, 8, 40, 48, 4, 'f'), R(19, 17, 26, 7, 2, 'a'), R(19, 30, 26, 7, 2, 'b'), C(22, 47, 2.5, 'd1'), C(32, 47, 2.5, 'd2'), C(42, 47, 2.5, 'd3')],
    search: [C(27, 27, 15, 'g'), P('M38 38 L54 54'), P('M20 24 H34'), P('M20 31 H30')],
    layout: [R(8, 10, 48, 44, 5, 'o'), P('M8 24 H56'), P('M30 24 V54'), P('M30 39 H56')],
    letter: [R(6, 14, 52, 36, 4, 'e'), P('M6 18 L32 36 L58 18')],
    camera: [P('M8 22 H20 L24 15 H40 L44 22 H56 V52 H8 Z'), C(32, 36, 10, 'l')],
    chip: [R(16, 16, 32, 32, 5, 'c'), R(25, 25, 14, 14, 2, 'i'), P('M24 8 V16'), P('M32 8 V16'), P('M40 8 V16'), P('M24 48 V56'), P('M32 48 V56'), P('M40 48 V56'), P('M8 24 H16'), P('M8 40 H16'), P('M48 24 H56'), P('M48 40 H56')],
    cloud: [P('M18 48 H48 Q58 48 58 38 Q58 28 48 28 Q46 16 34 16 Q24 16 21 26 Q8 26 8 37 Q8 48 18 48 Z')],
    shield: [P('M32 6 L54 14 V30 Q54 48 32 58 Q10 48 10 30 V14 Z'), P('M22 32 L29 39 L43 25')],
    dial: [C(32, 32, 22, 'o'), P('M32 32 L44 20'), P('M32 14 V18'), P('M14 32 H18'), P('M50 32 H46')],
    lock: [R(14, 28, 36, 28, 5, 'b'), P('M22 28 V20 Q22 10 32 10 Q42 10 42 20 V28'), P('M32 38 V46')],
    book: [P('M8 14 Q20 10 32 16 Q44 10 56 14 V52 Q44 48 32 54 Q20 48 8 52 Z'), P('M32 16 V54')],
    person: [C(32, 20, 10, 'h'), P('M12 56 Q12 36 32 36 Q52 36 52 56')],
    check: [P('M14 33 L27 46 L51 19')],
    globe: [C(32, 32, 24, 'o'), P('M8 32 H56'), P('M32 8 Q18 32 32 56'), P('M32 8 Q46 32 32 56')],
    extension: [P('M12 22 H24 Q24 12 32 12 Q40 12 40 22 H52 V34 Q42 34 42 42 Q42 50 52 50 V54 H12 Z')],
    browser: [R(6, 10, 52, 44, 5, 'w'), P('M6 22 H58'), C(13, 16, 1.5, 'a'), C(19, 16, 1.5, 'b')],
    android: [R(18, 6, 28, 52, 6, 'p'), P('M28 50 H36')],
  };
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" style={{ display: 'block', overflow: 'visible' }}>
      {parts[name]}
    </svg>
  );
}

/** Grey text bars, a "paragraph" of a page drawn as lines. `p` reveals them left to right. */
export function Bars({ n, w, color, p = 1, gap = 14, h = 9, seed = 1 }: { n: number; w: number; color: string; p?: number; gap?: number; h?: number; seed?: number }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap }}>
      {Array.from({ length: n }, (_, i) => {
        const len = i === n - 1 ? 0.55 : 0.78 + (((i * 37 + seed * 13) % 20) / 100);
        return <div key={i} style={{ width: w * len * Math.max(0, Math.min(1, p * 1.3 - i * 0.04)), height: h, borderRadius: h / 2, background: color }} />;
      })}
    </div>
  );
}

/** A rounded box: a card on the paper. */
export const box = (s: Style, extra: CSSProperties = {}): CSSProperties => ({
  background: BRAND.card,
  borderRadius: s.radius + 4,
  border: `2.5px solid ${alpha(s.fg, 0.14)}`,
  boxShadow: `0 16px 40px ${alpha(s.fg, 0.1)}, 0 2px 6px ${alpha(s.fg, 0.06)}`,
  ...extra,
});

/** A small pill label. */
export function Pill({ s, children, color, bg, size = 24, style }: { s: Style; children: ReactNode; color: string; bg: string; size?: number; style?: CSSProperties }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, padding: `${size * 0.3}px ${size * 0.7}px`, borderRadius: 999, background: bg, color, fontFamily: s.body, fontWeight: 600, fontSize: size, whiteSpace: 'nowrap', ...style }}>
      {children}
    </span>
  );
}

/**
 * An arrow drawn as an SVG path in a full-frame overlay. `d` is a path in composition px; `p` draws it; a head
 * appears at the end once the line is nearly drawn. `dashed` draws a dashed line (the cloud's "only if allowed").
 */
export function Arrow({ id, d, p, color, width = 6, dashed = false, head = true, end }: { id: string; d: string; p: number; color: string; width?: number; dashed?: boolean; head?: boolean; end?: { x: number; y: number; angle: number } }) {
  const q = Math.max(0, Math.min(1, p));
  return (
    <svg width={1920} height={1080} viewBox="0 0 1920 1080" style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none' }}>
      <defs>
        <mask id={`arrow-${id}`} maskUnits="userSpaceOnUse" x={-200} y={-200} width={2320} height={1480}>
          <path d={d} pathLength={1} fill="none" stroke="#fff" strokeWidth={width + 6} strokeDasharray={1} strokeDashoffset={1 - q} strokeLinecap="round" />
        </mask>
      </defs>
      <path d={d} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeDasharray={dashed ? `${width * 2.4} ${width * 2.2}` : undefined}
        mask={`url(#arrow-${id})`} />
      {head && end && q > 0.92 ? (
        <g transform={`translate(${end.x} ${end.y}) rotate(${end.angle})`} opacity={Math.min(1, (q - 0.92) / 0.08)}>
          <path d={`M0 0 L${-width * 3.4} ${-width * 2.2} M0 0 L${-width * 3.4} ${width * 2.2}`} stroke={color} strokeWidth={width} strokeLinecap="round" fill="none" />
        </g>
      ) : null}
    </svg>
  );
}

/** A desktop monitor outline holding `children` as its screen. */
export function Desktop({ s, w, h, children, style }: { s: Style; w: number; h: number; children?: ReactNode; style?: CSSProperties }) {
  return (
    <div style={{ position: 'absolute', width: w, ...style }}>
      <div style={{ width: w, height: h, borderRadius: 18, border: `10px solid ${s.fg}`, background: BRAND.card, overflow: 'hidden', position: 'relative', boxShadow: `0 24px 60px ${alpha(s.fg, 0.16)}` }}>
        {children}
      </div>
      <div style={{ width: w * 0.16, height: h * 0.1, background: s.fg, margin: '0 auto', clipPath: 'polygon(18% 0, 82% 0, 100% 100%, 0 100%)' }} />
      <div style={{ width: w * 0.3, height: 10, borderRadius: 5, background: s.fg, margin: '0 auto' }} />
    </div>
  );
}

/** A phone / tablet outline (portrait) holding `children` as its screen. */
export function Handheld({ s, w, h, children, style, bezel = 10 }: { s: Style; w: number; h: number; children?: ReactNode; style?: CSSProperties; bezel?: number }) {
  return (
    <div style={{ position: 'absolute', width: w, height: h, borderRadius: Math.min(w, h) * 0.14, border: `${bezel}px solid ${s.fg}`, background: BRAND.card, overflow: 'hidden', boxShadow: `0 24px 60px ${alpha(s.fg, 0.16)}`, ...style }}>
      {children}
    </div>
  );
}
