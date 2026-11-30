// VisionHero: the close. Two phases, one per beat.
// - "devices": every screen (desktop, laptop, tablet, phone, car) keeps a small model of its own; a raw page arrives
//   from the web and three verbs light up in turn: decides what matters, protects what's private (a value field
//   locks), fits the screen (the same content reflows to each device).
//   props.cues: [screens, model, arrive, decides, protects, fits] (ms, measured from the vision clip)
// - "architecture": the ideal architecture. Devices in a row, each with its model and a private vault; a shared guide
//   library reviewed by named people feeds them all; the cloud adds only what a device can't know, behind an
//   "asks first" gate; the vaults never send anything out.
//   props.cues: [guides, shared, cloud, asks, values] (ms, measured from the ideal clip)
import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { alpha, prog, useStyle, type MomentProps, type Style } from '@film/kit';
import { Fragment, type ReactNode } from 'react';
import { Arrow, BRAND, Bars, Icon, Paper, Pill, Tag, box, cuesOf, fr, rise } from './parts.tsx';

type Dev = { id: string; label: string; x: number; y: number; w: number; h: number; r: number; stand?: boolean };

/** A device outline with a "model" chip badge in its corner. */
function Device({ s, d, p, chipP, children }: { s: Style; d: Dev; p: number; chipP: number; children?: ReactNode }) {
  return (
    <div style={{ position: 'absolute', left: d.x, top: d.y, width: d.w, ...rise(p, 40) }}>
      <div style={{ position: 'relative', width: d.w, height: d.h, borderRadius: d.r, border: `9px solid ${s.fg}`, background: '#ffffff', overflow: 'hidden', boxShadow: `0 18px 44px ${alpha(s.fg, 0.14)}` }}>
        {children}
      </div>
      {d.stand ? <div style={{ width: d.w * 0.28, height: 14, background: s.fg, margin: '0 auto', borderRadius: '0 0 6px 6px' }} /> : null}
      <div style={{ position: 'absolute', right: -16, top: -18, width: 50, height: 50, borderRadius: 14, background: BRAND.device, display: 'flex', alignItems: 'center', justifyContent: 'center', transform: `scale(${chipP})`, boxShadow: `0 6px 14px ${alpha(s.fg, 0.2)}` }}>
        <Icon name="chip" size={34} color="#ffffff" width={5} />
      </div>
      <div style={{ textAlign: 'center', fontFamily: s.body, fontSize: 24, color: s.muted, marginTop: d.stand ? 6 : 14 }}>{d.label}</div>
    </div>
  );
}

/** What a device shows: raw bars first; "decides" leaves a title and a butter chip; "protects" locks a value field;
 *  "fits" reflows to the device's width (handled by the container). */
function Screen({ s, w, raw, decide, protect }: { s: Style; w: number; raw: number; decide: number; protect: number }) {
  const k = Math.max(0.6, Math.min(1.7, w / 250));
  return (
    <div style={{ position: 'absolute', inset: 0, padding: 14 * k }}>
      <div style={{ opacity: 1 - decide, position: 'absolute', inset: 14 * k }}>
        <Bars n={7} w={w - 40 * k} color={alpha(s.fg, 0.16)} gap={8 * k} h={7 * k} p={raw} seed={Math.round(w)} />
      </div>
      <div style={{ opacity: decide, display: 'flex', flexDirection: 'column', gap: 9 * k }}>
        <div style={{ width: (w - 40 * k) * 0.8, height: 13 * k, borderRadius: 6, background: s.fg }} />
        <div style={{ width: (w - 40 * k) * 0.6, height: 8 * k, borderRadius: 4, background: alpha(s.fg, 0.25) }} />
        <div style={{ alignSelf: 'flex-start', padding: `${4 * k}px ${10 * k}px`, borderRadius: 999, background: BRAND.butter, fontFamily: s.body, fontWeight: 700, fontSize: 14 * k, color: s.fg }}>by 31 March</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 * k, padding: `${5 * k}px ${8 * k}px`, borderRadius: 6, border: `2px solid ${alpha(s.fg, 0.3)}`, width: (w - 40 * k) * 0.85, opacity: protect > 0 ? 1 : 0.0 }}>
          <span style={{ fontFamily: s.mono, fontSize: 13 * k, color: s.fg, filter: `blur(${protect * 3}px)` }}>Olena K., Lesní 27</span>
          <span style={{ marginLeft: 'auto', opacity: protect }}><Icon name="lock" size={16 * k} color={BRAND.device} width={6} /></span>
        </div>
      </div>
    </div>
  );
}

function Devices({ s, f, cues }: { s: Style; f: number; cues: number[] }) {
  const [screens, model, arrive, decides, protects, fits] = cues;
  const tagP = prog(f, 0, 16, s.ease);
  const fitP = prog(f, fits, 24, s.ease);
  // "fits": each device's width grows or shrinks a little to show the content reflowing to it
  const devs: Dev[] = [
    { id: 'desk', label: 'Desktop', x: 150, y: 370, w: 440, h: 270, r: 14, stand: true },
    { id: 'laptop', label: 'Laptop', x: 660, y: 420, w: 340, h: 215, r: 12, stand: true },
    { id: 'tablet', label: 'Tablet', x: 1070, y: 360, w: 230, h: 310, r: 22 },
    { id: 'phone', label: 'Phone', x: 1370, y: 380, w: 150, h: 290, r: 24 },
    { id: 'car', label: 'Car screen', x: 1590, y: 470, w: 200, h: 130, r: 16 },
  ];
  const verbs = ['decides what matters', 'protects what’s private', 'fits it to the screen'];
  const verbAt = [decides, protects, fits];
  return (
    <AbsoluteFill>
      <Paper s={s} />
      <Tag s={s} p={tagP}>Where this is going</Tag>
      <div style={{ position: 'absolute', left: 120, top: 150, fontFamily: s.display, fontSize: 64, fontWeight: 700, color: s.fg, ...rise(tagP, 20) }}>
        Every screen keeps a small model of its own
      </div>
      {/* the web, top right: pages arrive as they are */}
      {devs.map((d, i) => {
        const p = prog(f, screens + i * 5, 18, s.ease);
        const chipP = prog(f, model + i * 4, 14, s.ease);
        const raw = prog(f, arrive + i * 4, 20, s.ease);
        const decide = prog(f, decides + i * 3, 18, s.ease);
        const protect = prog(f, protects + i * 3, 18, s.ease);
        const wob = 1 + 0.06 * Math.sin(fitP * Math.PI) * (i % 2 === 0 ? 1 : -1);
        const dd = { ...d, w: Math.round(d.w * wob) };
        return (
          <Device key={d.id} s={s} d={dd} p={p} chipP={chipP}>
            <Screen s={s} w={dd.w} raw={raw} decide={decide} protect={protect} />
          </Device>
        );
      })}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 830, display: 'flex', justifyContent: 'center', gap: 34 }}>
        {verbs.map((v, i) => {
          const at = verbAt[i] ?? 0;
          const p = prog(f, at, 16, s.ease);
          const on = interpolate(f, [at, at + 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
          return (
            <div key={v} style={{ ...rise(p, 20) }}>
              <Pill s={s} size={34} color={on > 0.5 ? s.fg : s.muted} bg={on > 0.5 ? BRAND.butter : alpha(s.fg, 0.06)}>
                <span style={{ fontFamily: s.display, fontWeight: 700 }}>{i + 1}</span> {v}
              </Pill>
            </div>
          );
        })}
      </div>
      <div style={{ position: 'absolute', right: 130, top: 260, display: 'flex', alignItems: 'center', gap: 14, ...rise(prog(f, arrive - 6, 16, s.ease), 12) }}>
        <Icon name="globe" size={52} color={s.muted} p={prog(f, arrive - 6, 24, s.ease)} />
        <span style={{ fontFamily: s.body, fontSize: 26, color: s.muted }}>pages arrive as they are</span>
      </div>
    </AbsoluteFill>
  );
}

function Ideal({ s, f, cues }: { s: Style; f: number; cues: number[] }) {
  const [guides, shared, cloud, asks, values] = cues;
  const tagP = prog(f, 0, 16, s.ease);
  const devP = prog(f, 0, 20, s.ease);
  const guideP = prog(f, guides + 4, 18, s.ease);
  const cloudP = prog(f, cloud, 18, s.ease);
  const asksP = prog(f, asks, 16, s.ease);
  const valuesP = prog(f, values, 20, s.ease);

  const row = [
    { label: 'Desktop', icon: 'browser' as const },
    { label: 'Laptop', icon: 'browser' as const },
    { label: 'Tablet', icon: 'android' as const },
    { label: 'Phone', icon: 'android' as const },
  ];
  const W = 300, H = 220, GAP = 60, Y = 560;
  const left = (1920 - (W * 4 + GAP * 3)) / 2;
  const G = { x: 260, y: 250, w: 560, h: 150 };
  const C = { x: 1100, y: 250, w: 560, h: 150 };
  return (
    <AbsoluteFill>
      <Paper s={s} />
      <Tag s={s} p={tagP}>The ideal architecture</Tag>

      {/* two buses: the guides (solid) and the cloud (dashed), each dropping into every device */}
      <Arrow id="gstem" d={`M${G.x + G.w / 2} ${G.y + G.h} V 470`} p={prog(f, shared - 6, 8, s.ease)} color={s.fg} width={5} head={false} />
      <Arrow id="gbus" d={`M${left + W / 2 - 30} 470 H ${left + 3 * (W + GAP) + W / 2 - 30}`} p={prog(f, shared - 2, 14, s.ease)} color={s.fg} width={5} head={false} />
      <Arrow id="cstem" d={`M${C.x + C.w / 2} ${C.y + C.h} V 510`} p={prog(f, asks - 4, 8, s.ease)} color={BRAND.cloud} width={5} dashed head={false} />
      <Arrow id="cbus" d={`M${left + 3 * (W + GAP) + W / 2 + 30} 510 H ${left + W / 2 + 30}`} p={prog(f, asks, 14, s.ease)} color={BRAND.cloud} width={5} dashed head={false} />
      {row.map((_, i) => {
        const cx = left + i * (W + GAP) + W / 2;
        return (
          <Fragment key={i}>
            <Arrow id={`g${i}`} d={`M${cx - 30} 470 V ${Y - 8}`} p={prog(f, shared + 6 + i * 3, 12, s.ease)} color={s.fg} width={5} end={{ x: cx - 30, y: Y - 8, angle: 90 }} />
            <Arrow id={`c${i}`} d={`M${cx + 30} 510 V ${Y - 8}`} p={prog(f, asks + 10 + i * 3, 12, s.ease)} color={BRAND.cloud} width={5} dashed end={{ x: cx + 30, y: Y - 8, angle: 90 }} />
          </Fragment>
        );
      })}

      {/* shared guide library */}
      <div style={{ position: 'absolute', left: G.x, top: G.y, width: G.w, ...rise(guideP, 24) }}>
        <div style={{ ...box(s, { height: G.h, display: 'flex', alignItems: 'center', gap: 22, padding: '0 28px' }) }}>
          <Icon name="book" size={72} p={guideP} color={s.fg} />
          <div>
            <div style={{ fontFamily: s.display, fontSize: 36, fontWeight: 700, color: s.fg }}>Shared guides</div>
            <div style={{ fontFamily: s.body, fontSize: 24, color: s.muted, marginTop: 4, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Icon name="person" size={26} color={s.muted} width={5} /> checked by named people
            </div>
          </div>
        </div>
      </div>

      {/* the cloud, behind an asks-first gate */}
      <div style={{ position: 'absolute', left: C.x, top: C.y, width: C.w, ...rise(cloudP, 24) }}>
        <div style={{ ...box(s, { height: C.h, display: 'flex', alignItems: 'center', gap: 22, padding: '0 28px', borderColor: BRAND.cloud, borderWidth: 4 }) }}>
          <Icon name="cloud" size={72} p={cloudP} color={BRAND.cloud} />
          <div>
            <div style={{ fontFamily: s.display, fontSize: 36, fontWeight: 700, color: s.fg }}>The cloud</div>
            <div style={{ fontFamily: s.body, fontSize: 24, color: s.muted, marginTop: 4 }}>only what a device can’t know</div>
          </div>
        </div>
        <div style={{ position: 'absolute', right: -14, bottom: -26, ...rise(asksP, 10) }}>
          <Pill s={s} size={24} color="#ffffff" bg={BRAND.cloud}>asks first</Pill>
        </div>
      </div>

      {/* devices, each with its model and a private vault */}
      {row.map((d, i) => {
        const x = left + i * (W + GAP);
        const lockOn = prog(f, values + i * 3, 14, s.ease);
        return (
          <div key={d.label} style={{ position: 'absolute', left: x, top: Y, width: W, ...rise(prog(f, i * 3, 18, s.ease) * devP, 30) }}>
            <div style={{ ...box(s, { height: H, padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }) }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <Icon name={d.icon} size={44} color={s.fg} />
                <div style={{ fontFamily: s.display, fontSize: 30, fontWeight: 700, color: s.fg }}>{d.label}</div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontFamily: s.body, fontSize: 22, color: BRAND.device, fontWeight: 600 }}>
                <Icon name="chip" size={30} color={BRAND.device} width={5} /> its own model
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderRadius: 10, background: lockOn > 0.5 ? alpha(BRAND.device, 0.12) : alpha(s.fg, 0.05), border: `2px solid ${lockOn > 0.5 ? BRAND.device : alpha(s.fg, 0.12)}`, fontFamily: s.body, fontSize: 22, color: s.fg }}>
                <Icon name="lock" size={26} color={lockOn > 0.5 ? BRAND.device : s.muted} width={5} /> your words and values
              </div>
            </div>
          </div>
        );
      })}

      <div style={{ position: 'absolute', left: 0, right: 0, top: 870, textAlign: 'center', fontFamily: s.display, fontStyle: 'italic', fontSize: 46, color: s.fg, ...rise(valuesP, 16) }}>
        Your own words and values stay with you.
      </div>
    </AbsoluteFill>
  );
}

export function VisionHero({ props }: MomentProps) {
  const f = useCurrentFrame();
  const s = useStyle();
  if (props.phase === 'architecture') {
    return <Ideal s={s} f={f} cues={cuesOf(props.cues, [0, 1996, 3215, 5987, 6653]).map((ms) => fr(ms))} />;
  }
  return <Devices s={s} f={f} cues={cuesOf(props.cues, [1697, 3697, 5152, 7698, 9031, 10789]).map((ms) => fr(ms))} />;
}
