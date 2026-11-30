// ArchHero: the architecture builds as it is said. Surfaces (Chrome extension, web app, Android) feed Firebase AI
// Logic, which runs Gemini Nano on the device first (thick green arrow) and reaches Gemini in the cloud only when a
// task allows it (dashed pink arrow). Then App Check on the calls, Remote Config steering, and a lock around the
// device: what you type never leaves it.
// props: { cues: [logic, nano, cloud, appCheck, remoteConfig, values] } (ms, measured from the arch clip)
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { alpha, prog, useStyle, type MomentProps, type Style } from '@film/kit';
import type { ReactNode } from 'react';
import { Arrow, BRAND, Icon, Paper, Pill, Tag, box, cuesOf, fr, rise, type IconName } from './parts.tsx';

function Node({ s, x, y, w, h, p, icon, title, sub, color, iconColor, children }: { s: Style; x: number; y: number; w: number; h: number; p: number; icon: IconName; title: string; sub?: string; color?: string; iconColor?: string; children?: ReactNode }) {
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: w, height: h, ...rise(p, 30) }}>
      <div style={{ ...box(s, { width: w, height: h, padding: '0 26px', display: 'flex', alignItems: 'center', gap: 22, borderColor: color ?? alpha(s.fg, 0.14), borderWidth: color ? 4 : 2.5 }) }}>
        <Icon name={icon} size={Math.min(76, h * 0.55)} p={p} color={iconColor ?? s.fg} />
        <div>
          <div style={{ fontFamily: s.display, fontSize: 36, fontWeight: 700, color: s.fg, lineHeight: 1.1 }}>{title}</div>
          {sub ? <div style={{ fontFamily: s.body, fontSize: 24, color: s.muted, marginTop: 6 }}>{sub}</div> : null}
        </div>
        {children}
      </div>
    </div>
  );
}

export function ArchHero({ props }: MomentProps) {
  const f = useCurrentFrame();
  const s = useStyle();
  const [logic, nano, cloud, appCheck, remote, values] = cuesOf(props.cues, [783, 2284, 5024, 8678, 10570, 12985]).map((ms) => fr(ms));

  const tagP = prog(f, 0, 16, s.ease);
  const surf = [0, 4, 8].map((d) => prog(f, d, 18, s.ease));
  const logicP = prog(f, logic, 18, s.ease);
  const inArrows = prog(f, logic + 6, 20, s.ease);
  const nanoP = prog(f, nano, 18, s.ease);
  const nanoArrow = prog(f, nano - 4, 18, s.ease);
  const cloudArrow = prog(f, cloud, 22, s.ease);
  const cloudP = prog(f, cloud + 10, 18, s.ease);
  const checkP = prog(f, appCheck, 18, s.ease);
  const remoteP = prog(f, remote, 18, s.ease);
  const valuesP = prog(f, values, 20, s.ease);

  // geometry (composition px)
  const S = { x: 120, w: 400, h: 120, ys: [330, 500, 670] };
  const L = { x: 760, y: 470, w: 420, h: 200 };
  const D = { x: 1390, y: 280, w: 420, h: 170 };
  const C = { x: 1390, y: 700, w: 420, h: 170 };
  const lx = L.x, ly = L.y + L.h / 2;

  return (
    <AbsoluteFill>
      <Paper s={s} />
      <Tag s={s} p={tagP}>Under the hood</Tag>
      <div style={{ position: 'absolute', left: 120, top: 150, fontFamily: s.display, fontSize: 64, fontWeight: 700, color: s.fg, ...rise(tagP, 20) }}>
        Hybrid AI, device first
      </div>

      {/* arrows first, under the boxes */}
      {S.ys.map((y, i) => (
        <Arrow key={i} id={`in${i}`} d={`M${S.x + S.w} ${y + S.h / 2} C ${S.x + S.w + 110} ${y + S.h / 2}, ${lx - 120} ${ly}, ${lx - 4} ${ly}`} p={inArrows} color={alpha(s.fg, 0.45)} width={5} head={i === 1} end={{ x: lx - 4, y: ly, angle: 0 }} />
      ))}
      <Arrow id="nano" d={`M${L.x + L.w} ${L.y + 60} C ${L.x + L.w + 100} ${L.y + 60}, ${D.x - 120} ${D.y + D.h / 2}, ${D.x - 6} ${D.y + D.h / 2}`} p={nanoArrow} color={BRAND.device} width={11} end={{ x: D.x - 6, y: D.y + D.h / 2, angle: 0 }} />
      <Arrow id="cloud" d={`M${L.x + L.w} ${L.y + L.h - 60} C ${L.x + L.w + 100} ${L.y + L.h - 60}, ${C.x - 120} ${C.y + C.h / 2}, ${C.x - 6} ${C.y + C.h / 2}`} p={cloudArrow} color={BRAND.cloud} width={7} dashed end={{ x: C.x - 6, y: C.y + C.h / 2, angle: 0 }} />

      {/* surfaces */}
      {(['extension', 'browser', 'android'] as IconName[]).map((icon, i) => (
        <Node key={icon} s={s} x={S.x} y={S.ys[i] ?? 0} w={S.w} h={S.h} p={surf[i] ?? 1} icon={icon} title={['Chrome extension', 'Web app', 'Android'][i] ?? ''} />
      ))}

      {/* Firebase AI Logic */}
      <div style={{ position: 'absolute', left: L.x, top: L.y, width: L.w, height: L.h, ...rise(logicP, 30) }}>
        <div style={{ ...box(s, { width: L.w, height: L.h, background: s.fg, borderColor: s.fg, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '0 34px' }) }}>
          <div style={{ fontFamily: s.body, fontWeight: 600, fontSize: 22, letterSpacing: '0.16em', textTransform: 'uppercase', color: BRAND.butter }}>Firebase AI Logic</div>
          <div style={{ fontFamily: s.display, fontSize: 40, fontWeight: 700, color: '#ffffff', marginTop: 10, lineHeight: 1.15 }}>Hybrid inference</div>
          <div style={{ fontFamily: s.body, fontSize: 24, color: alpha('#ffffff', 0.78), marginTop: 8 }}>device first, cloud if allowed</div>
        </div>
      </div>

      {/* on device */}
      <div style={{ position: 'absolute', left: D.x - 22, top: D.y - 22, width: D.w + 44, height: D.h + 92, borderRadius: s.radius + 18, border: `4px dashed ${BRAND.device}`, opacity: valuesP, transform: `scale(${0.96 + 0.04 * valuesP})` }} />
      <Node s={s} x={D.x} y={D.y} w={D.w} h={D.h} p={nanoP} icon="chip" iconColor={BRAND.device} color={BRAND.device} title="Gemini Nano" sub="on your device" />
      <div style={{ position: 'absolute', left: D.x, top: D.y + D.h + 14, width: D.w, display: 'flex', justifyContent: 'center', ...rise(valuesP, 10) }}>
        <Pill s={s} size={24} color="#ffffff" bg={BRAND.device}><span style={{ display: 'inline-flex' }}><Icon name="lock" size={26} color="#ffffff" width={5} /></span>What you type stays here</Pill>
      </div>

      {/* cloud */}
      <Node s={s} x={C.x} y={C.y} w={C.w} h={C.h} p={cloudP} icon="cloud" iconColor={BRAND.cloud} color={BRAND.cloud} title="Gemini" sub="in the cloud" />
      <div style={{ position: 'absolute', left: 1120, top: 850, width: 250, fontFamily: s.body, fontSize: 24, lineHeight: 1.25, color: BRAND.cloud, fontWeight: 600, textAlign: 'right', ...rise(cloudP, 10) }}>
        only when the task allows
      </div>

      {/* App Check on the calls */}
      <div style={{ position: 'absolute', left: 560, top: 680, display: 'flex', alignItems: 'center', gap: 14, ...rise(checkP, 16) }}>
        <div style={{ width: 84, height: 84, borderRadius: 999, background: '#ffffff', border: `3px solid ${s.fg}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="shield" size={54} p={checkP} color={s.fg} />
        </div>
        <div style={{ fontFamily: s.body, fontSize: 26, fontWeight: 600, color: s.fg, lineHeight: 1.2 }}>App Check<br /><span style={{ fontWeight: 400, color: s.muted }}>guards every call</span></div>
      </div>

      {/* Remote Config */}
      <div style={{ position: 'absolute', left: L.x + 40, top: 320, display: 'flex', alignItems: 'center', gap: 14, ...rise(remoteP, 16) }}>
        <div style={{ width: 84, height: 84, borderRadius: 999, background: '#ffffff', border: `3px solid ${s.fg}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ transform: `rotate(${-40 + 80 * remoteP}deg)` }}><Icon name="dial" size={54} p={remoteP} color={s.fg} /></div>
        </div>
        <div style={{ fontFamily: s.body, fontSize: 26, fontWeight: 600, color: s.fg, lineHeight: 1.2 }}>Remote Config<br /><span style={{ fontWeight: 400, color: s.muted }}>steers the models</span></div>
      </div>
    </AbsoluteFill>
  );
}
