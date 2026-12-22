import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type TabIconName = 'card' | 'members' | 'events' | 'more';

export function TabIcon({ name, tint, size = 24 }: { name: TabIconName; tint: string; size?: number }) {
  const line = { stroke: tint, strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' } as const;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      {name === 'card' ? (
        <>
          <Rect x={3} y={5} width={18} height={14} rx={2.5} {...line} />
          <Circle cx={8.5} cy={10.5} r={1.8} {...line} />
          <Path d="M5.8 15.8c.5-1.4 1.5-2 2.7-2s2.2.6 2.7 2M14.5 10h3.5M14.5 14h3.5" {...line} />
        </>
      ) : name === 'members' ? (
        <>
          <Circle cx={9} cy={8} r={3.5} {...line} />
          <Path d="M2.8 19.5c.6-3.4 3-5.2 6.2-5.2s5.6 1.8 6.2 5.2M15.5 4.8a3.5 3.5 0 0 1 0 6.4M17.8 14.9c1.8.8 3 2.3 3.4 4.6" {...line} />
        </>
      ) : name === 'events' ? (
        <>
          <Rect x={3.5} y={5} width={17} height={15.5} rx={2.5} {...line} />
          <Path d="M3.5 10h17M8 3v4M16 3v4" {...line} />
        </>
      ) : (
        <Path d="M4 7h16M4 12h16M4 17h16" {...line} />
      )}
    </Svg>
  );
}
