// UseCasesHero: five use-case cards arrive one by one as the narrator names them - Read, Fill, Check, Layout,
// Letter - each with a line icon that draws itself, a one-word title and a short line.
// props: { cues: [read, fill, check, layout, letter] } (ms from the beat's start, measured from the usecases clip)
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { alpha, prog, useStyle, type MomentProps } from '@film/kit';
import { BRAND, Icon, Paper, Pill, Tag, box, cuesOf, fr, rise, type IconName } from './parts.tsx';

const CASES: { icon: IconName; icon2?: IconName; title: string; sub: string; where: 'device' | 'cloud' }[] = [
  { icon: 'page', icon2: 'translate', title: 'Read', sub: 'A cluttered page, in your language', where: 'device' },
  { icon: 'form', title: 'Fill', sub: 'A foreign form, one question at a time', where: 'device' },
  { icon: 'search', title: 'Check', sub: 'The claims in a news story', where: 'cloud' },
  { icon: 'layout', title: 'Layout', sub: 'A long page as a clear layout', where: 'device' },
  { icon: 'letter', icon2: 'camera', title: 'Letter', sub: 'A paper letter, from a photo', where: 'device' },
];

export function UseCasesHero({ props }: MomentProps) {
  const f = useCurrentFrame();
  const s = useStyle();
  const cues = cuesOf(props.cues, [0, 2547, 5440, 7408, 9608]).map((ms) => fr(ms));
  const tagP = prog(f, 0, 16, s.ease);
  const W = 312;
  const GAP = 28;
  const left = (1920 - (W * 5 + GAP * 4)) / 2;
  return (
    <AbsoluteFill>
      <Paper s={s} />
      <Tag s={s} p={tagP}>What it does</Tag>
      <div style={{ position: 'absolute', left: 120, top: 150, fontFamily: s.display, fontSize: 72, fontWeight: 700, color: s.fg, letterSpacing: '-0.01em', ...rise(tagP, 20) }}>
        One idea, five everyday jobs
      </div>
      {CASES.map((c, i) => {
        const at = cues[i] ?? 0;
        const p = prog(f, at, 18, s.ease);
        const ic = prog(f, at + 3, 26, s.ease);
        const ic2 = prog(f, at + 14, 22, s.ease);
        // the card being spoken is lifted; the earlier ones settle back
        const next = cues[i + 1];
        const active = f >= at && (next === undefined || f < next);
        const lift = active ? prog(f, at, 12, s.ease) : 1 - prog(f, next ?? at, 12, s.ease);
        const cloud = c.where === 'cloud';
        return (
          <div key={c.title} style={{ position: 'absolute', left: left + i * (W + GAP), top: 330, width: W, ...rise(p, 60) }}>
            <div style={{ ...box(s, { height: 520, padding: '40px 32px', display: 'flex', flexDirection: 'column', transform: `translateY(${-18 * lift}px)`, borderColor: active ? s.accent : alpha(s.fg, 0.14) }) }}>
              <div style={{ display: 'flex', gap: 14, alignItems: 'flex-end', height: 110 }}>
                <Icon name={c.icon} size={104} p={ic} color={s.fg} width={3.4} />
                {c.icon2 ? <Icon name={c.icon2} size={62} p={ic2} color={s.accent} width={4} /> : null}
              </div>
              <div style={{ fontFamily: s.display, fontSize: 60, fontWeight: 700, color: s.fg, marginTop: 34 }}>{c.title}</div>
              <div style={{ fontFamily: s.body, fontSize: 28, color: s.muted, lineHeight: 1.35, marginTop: 12 }}>{c.sub}</div>
              <div style={{ marginTop: 'auto', opacity: ic2 }}>
                <Pill s={s} size={21} color="#ffffff" bg={cloud ? BRAND.cloud : BRAND.device}>{cloud ? '● In the cloud, asks first' : '● On this device'}</Pill>
              </div>
            </div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
}
