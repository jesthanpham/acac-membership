import Svg, { Circle, Path, Rect } from 'react-native-svg';
import type { ReactNode } from 'react';
import { color } from './theme';

/** 24px line icons. `P` is a stroke path. */
const P = (d: string) => <Path d={d} />;

const ICONS = {
  card: (
    <>
      <Rect x={2.75} y={5} width={18.5} height={14} rx={2.5} />
      <Circle cx={8} cy={11} r={2} />
      {P('M5.5 16c.5-1.2 1.4-1.8 2.5-1.8s2 .6 2.5 1.8M14 10h4M14 14h4')}
    </>
  ),
  people: (
    <>
      <Circle cx={9} cy={8} r={3.25} />
      {P('M2.75 19.5c.5-3.4 2.9-5.25 6.25-5.25s5.75 1.85 6.25 5.25M15.5 5a3.25 3.25 0 0 1 0 6M18 14.75c1.8.8 2.9 2.4 3.25 4.75')}
    </>
  ),
  calendar: (
    <>
      <Rect x={3.5} y={5} width={17} height={15.5} rx={2.5} />
      {P('M3.5 10h17M8 2.75V6.5M16 2.75V6.5')}
    </>
  ),
  more: (
    <>
      <Circle cx={5} cy={12} r={0.9} />
      <Circle cx={12} cy={12} r={0.9} />
      <Circle cx={19} cy={12} r={0.9} />
    </>
  ),
  menu: P('M4 7h16M4 12h16M4 17h16'),
  scan: P('M3.5 8V5.5a2 2 0 0 1 2-2H8M16 3.5h2.5a2 2 0 0 1 2 2V8M20.5 16v2.5a2 2 0 0 1-2 2H16M8 20.5H5.5a2 2 0 0 1-2-2V16M4 12h16'),
  check: P('M4.5 12.5l5 5 10-11'),
  cross: P('M6 6l12 12M18 6L6 18'),
  warning: P('M12 4L2.75 20h18.5L12 4zM12 10v4.5M12 17.25v.1'),
  info: (
    <>
      <Circle cx={12} cy={12} r={9} />
      {P('M12 11v5.5M12 7.5v.1')}
    </>
  ),
  camera: (
    <>
      {P('M4.5 7.5h3L9.25 5h5.5l1.75 2.5h3a1.75 1.75 0 0 1 1.75 1.75v8.5a1.75 1.75 0 0 1-1.75 1.75h-15a1.75 1.75 0 0 1-1.75-1.75v-8.5A1.75 1.75 0 0 1 4.5 7.5z')}
      <Circle cx={12} cy={13.25} r={3.5} />
    </>
  ),
  'chevron-right': P('M9 5l7 7-7 7'),
  'chevron-left': P('M15 5l-7 7 7 7'),
  share: P('M12 15V3.5M7.5 7.5L12 3l4.5 4.5M7 11H5.5v9.5h13V11H17'),
  search: (
    <>
      <Circle cx={10.5} cy={10.5} r={6.75} />
      {P('M15.5 15.5l5 5')}
    </>
  ),
  upload: P('M12 16V4.5M7.5 8.5L12 4l4.5 4.5M4 15.5V20h16v-4.5'),
  download: P('M12 4v11.5M7.5 11.5L12 16l4.5-4.5M4 15.5V20h16v-4.5'),
  clock: (
    <>
      <Circle cx={12} cy={12} r={9} />
      {P('M12 7v5.25l3.5 2')}
    </>
  ),
  ban: (
    <>
      <Circle cx={12} cy={12} r={9} />
      {P('M5.75 18.25l12.5-12.5')}
    </>
  ),
  offline: P('M3 3l18 18M8.5 15.5a5 5 0 0 1 7 0M5.5 12.25a9.5 9.5 0 0 1 4.25-2.5M13.75 9.6a9.5 9.5 0 0 1 4.75 2.65M2.5 8.75a14 14 0 0 1 4-2.65M10.5 5.1A14 14 0 0 1 21.5 8.75M12 19v.1'),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof ICONS;

/**
 * A line icon. Decorative: screen readers skip it, so put the words next to it or label the control.
 * - `name`: which icon
 * - `size`: px, default 24
 * - `tint`: stroke colour, default ink
 * - `weight`: stroke width on the 24px grid, default 1.75
 */
export function Icon({ name, size = 24, tint = color.ink, weight = 1.75 }: { name: IconName; size?: number; tint?: string; weight?: number }) {
  return (
    <Svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={tint} strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round">
      {ICONS[name]}
    </Svg>
  );
}
