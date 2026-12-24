import { useEffect, useState } from 'react';
import { Animated, Easing, Text, type StyleProp, type TextStyle } from 'react-native';
import { serverNow } from '@/domain/clock';
import { useReducedMotion } from '@/ui/useReducedMotion';

const fmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'America/Toronto',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export function formatClock(d: Date): string {
  return fmt.format(d);
}

/**
 * Ticking HH:MM:SS (Ottawa) from the server clock. A frozen screenshot of this gives itself away. The seconds
 * brighten on each tick unless reduced motion is on.
 */
export function LiveClock({ offsetMs, style }: { offsetMs: number; style?: StyleProp<TextStyle> }) {
  const [tick, setTick] = useState(0);
  const reduced = useReducedMotion();
  const [glow] = useState(() => new Animated.Value(1));
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (reduced || tick === 0) return;
    glow.setValue(0.6);
    const pulse = Animated.timing(glow, { toValue: 1, duration: 700, easing: Easing.out(Easing.quad), useNativeDriver: false });
    pulse.start();
    return () => {
      pulse.stop();
      glow.setValue(1);
    };
  }, [tick, reduced, glow]);
  const time = formatClock(serverNow(offsetMs));
  return (
    <Text accessibilityRole="timer" accessibilityLabel={`Time now ${time}`} style={[{ fontVariant: ['tabular-nums'] }, style]}>
      {time.slice(0, 6)}
      <Animated.Text style={{ opacity: glow }}>{time.slice(6)}</Animated.Text>
    </Text>
  );
}
