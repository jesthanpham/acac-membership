import Svg, { Circle, Path, Rect } from 'react-native-svg';
import type { ReactNode } from 'react';
import { color } from './theme';

/** 24px line icons. `P` is a stroke path. */
const P = (d: string) => <Path d={d} />;

const ICONS = {
  card: (
    <>
      <Rect x={2.5} y={5} width={19} height={14} rx={1.5} />
      {P('M6 9h4v6H6zM13.5 10h5M13.5 14h5')}
    </>
  ),
  people: (
    <>
      <Circle cx={9} cy={8} r={3.5} />
      {P('M2.5 20c0-4 2.5-6 6.5-6s6.5 2 6.5 6M15.5 4.8a3.5 3.5 0 0 1 0 6.4M18 14.6c2.3.8 3.5 2.6 3.5 5.4')}
    </>
  ),
  calendar: (
    <>
      <Rect x={3} y={5} width={18} height={16} rx={1.5} />
      {P('M3 10h18M8 2.5V7M16 2.5V7')}
    </>
  ),
  menu: P('M4 6h16M4 12h16M4 18h16'),
  scan: P('M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5M3 12h18'),
  check: P('M4.5 12.5l5 5 10-11'),
  'check-circle': (
    <>
      <Circle cx={12} cy={12} r={9.5} />
      {P('M7.5 12.5l3 3 6-6.5')}
    </>
  ),
  'alert-circle': (
    <>
      <Circle cx={12} cy={12} r={9.5} />
      {P('M12 7v6M12 16.6v.1')}
    </>
  ),
  portrait: (
    <>
      <Rect x={3} y={4} width={18} height={16} rx={1} />
      <Circle cx={12} cy={10.5} r={2.8} />
      {P('M6.5 20c.5-3.5 2.5-5 5.5-5s5 1.5 5.5 5')}
    </>
  ),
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
      <Circle cx={10.5} cy={10.5} r={7} />
      {P('M16 16l5 5')}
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
 * - `weight`: stroke width on the 24px grid, default 2
 */
export function Icon({ name, size = 24, tint = color.ink, weight = 2 }: { name: IconName; size?: number; tint?: string; weight?: number }) {
  return (
    <Svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={tint} strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round">
      {ICONS[name]}
    </Svg>
  );
}
