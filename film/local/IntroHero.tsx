// IntroHero: a cluttered page on a desktop (banners, an ad, a cookie bar, dense foreign text as grey bars); at
// "Distill turns" a sweep clears it into one clean card with a highlighted deadline chip; at "only what matters"
// the name and tagline settle; at "desktop or your phone" a phone beside it shows the same clean card.
// props: { cues: [turn, matters, desktop, phone] } (ms from the beat's start, measured from the intro clip)
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { alpha, prog, useStyle, type MomentProps, type Style } from '@film/kit';
import { BRAND, Bars, Desktop, Handheld, Paper, Pill, cuesOf, fr, rise } from './parts.tsx';

/** The clutter, drawn: a banner strip, an ad box, a sidebar of links, a cookie bar and a wall of grey text. */
function Clutter({ s, out }: { s: Style; out: number }) {
  const grey = alpha(s.fg, 0.18);
  const o = 1 - out;
  return (
    <AbsoluteFill style={{ padding: 22, opacity: o }}>
      <div style={{ height: 54, borderRadius: 8, background: 'repeating-linear-gradient(45deg, #ffd6e8, #ffd6e8 18px, #ffe9a8 18px, #ffe9a8 36px)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: s.body, fontWeight: 800, fontSize: 24, color: '#9b1d5a' }}>
        AKCE! −70 % JEN DNES
      </div>
      <div style={{ display: 'flex', gap: 20, marginTop: 20 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontFamily: s.display, fontSize: 30, fontWeight: 700, color: alpha(s.fg, 0.75), marginBottom: 14 }}>Oznámení o místním poplatku</div>
          <Bars n={9} w={560} color={grey} gap={12} h={10} seed={3} />
        </div>
        <div style={{ width: 190, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ height: 150, borderRadius: 8, background: '#dfe8ff', border: '2px dashed #8aa2ff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: s.body, fontWeight: 700, color: '#4a63d8', fontSize: 22 }}>REKLAMA</div>
          <Bars n={5} w={190} color={alpha(s.fg, 0.12)} gap={10} h={8} seed={7} />
        </div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 74, background: s.fg, display: 'flex', alignItems: 'center', gap: 18, padding: '0 26px' }}>
        <div style={{ flex: 1 }}><Bars n={2} w={420} color={alpha('#ffffff', 0.35)} gap={10} h={8} /></div>
        <div style={{ padding: '10px 22px', borderRadius: 8, background: BRAND.butter, fontFamily: s.body, fontWeight: 700, fontSize: 20, color: s.fg }}>Přijmout vše</div>
      </div>
    </AbsoluteFill>
  );
}

/** The distilled card: a title, the one thing to do, a deadline chip in butter, a "where it ran" chip. */
function Clean({ s, p, scale = 1 }: { s: Style; p: number; scale?: number }) {
  return (
    <AbsoluteFill style={{ padding: 34 * scale, display: 'flex', flexDirection: 'column', gap: 18 * scale, ...rise(p, 24) }}>
      <div style={{ fontFamily: s.display, fontSize: 38 * scale, fontWeight: 700, color: s.fg, lineHeight: 1.15 }}>Waste fee for 2027</div>
      <div style={{ fontFamily: s.body, fontSize: 25 * scale, color: s.muted, lineHeight: 1.35 }}>Pay 800 CZK per person to the village account.</div>
      <div style={{ display: 'flex', gap: 12 * scale, flexWrap: 'wrap' }}>
        <Pill s={s} size={23 * scale} color={s.fg} bg={BRAND.butter}>Deadline · 31 March 2027</Pill>
      </div>
      <div style={{ marginTop: 'auto', display: 'flex' }}>
        <Pill s={s} size={20 * scale} color="#ffffff" bg={BRAND.device}>● On this device</Pill>
      </div>
    </AbsoluteFill>
  );
}

export function IntroHero({ props }: MomentProps) {
  const f = useCurrentFrame();
  const s = useStyle();
  const [turn, matters, desktop, phone] = cuesOf(props.cues, [4580, 7378, 9096, 10113]).map((ms) => fr(ms));

  const deskIn = prog(f, 0, 20, s.ease);
  const sweep = prog(f, turn, 22, s.ease);
  const cleanP = prog(f, turn + 12, 18, s.ease);
  const nameP = prog(f, turn - 4, 22, s.ease);
  const tagP = prog(f, matters, 18, s.ease);
  // the desktop slides left to make room for the phone
  const shift = prog(f, desktop - 6, 22, s.ease);
  const phoneP = prog(f, phone - 14, 22, s.ease);
  const phoneClean = prog(f, phone - 2, 16, s.ease);

  const deskX = interpolate(shift, [0, 1], [560, 360]);
  const W = 860;
  const H = 540;
  return (
    <AbsoluteFill>
      <Paper s={s} />
      {/* the name, top-left */}
      <div style={{ position: 'absolute', left: 120, top: 96 }}>
        <div style={{ fontFamily: s.display, fontSize: 112, fontWeight: 700, color: s.fg, letterSpacing: '-0.02em', lineHeight: 1, ...rise(nameP, 30) }}>Distill</div>
        <div style={{ fontFamily: s.display, fontStyle: 'italic', fontSize: 44, color: s.accent, marginTop: 10, ...rise(tagP, 16) }}>only what matters</div>
      </div>
      <div style={{ position: 'absolute', left: deskX, top: 330, ...rise(deskIn, 40) }}>
        <Desktop s={s} w={W} h={H}>
          <Clutter s={s} out={sweep} />
          {/* the sweep: a butter band that wipes left to right across the screen */}
          {sweep > 0 && sweep < 1 ? (
            <div style={{ position: 'absolute', top: 0, bottom: 0, left: `${sweep * 120 - 20}%`, width: '14%', background: `linear-gradient(90deg, transparent, ${alpha(BRAND.butter, 0.95)}, transparent)` }} />
          ) : null}
          <Clean s={s} p={cleanP} scale={1.3} />
        </Desktop>
      </div>
      <div style={{ position: 'absolute', left: 1330, top: 300, ...rise(phoneP, 60) }}>
        <Handheld s={s} w={300} h={600} bezel={12}>
          <div style={{ height: 26, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
            <div style={{ width: 70, height: 8, borderRadius: 4, background: alpha(s.fg, 0.25) }} />
          </div>
          <div style={{ position: 'absolute', inset: '26px 0 0 0' }}>
            <Clean s={s} p={phoneClean} scale={0.78} />
          </div>
        </Handheld>
      </div>
      <div style={{ position: 'absolute', left: 1330, top: 930, width: 300, textAlign: 'center', fontFamily: s.body, fontSize: 26, color: s.muted, ...rise(phoneClean, 10) }}>
        and on your phone
      </div>
    </AbsoluteFill>
  );
}
