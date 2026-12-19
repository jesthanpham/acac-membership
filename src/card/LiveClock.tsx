import { useEffect, useState } from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';
import { serverNow } from '@/domain/clock';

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

/** Ticking HH:MM:SS (Toronto) from the server clock. A frozen screenshot of this gives itself away. */
export function LiveClock({ offsetMs, style }: { offsetMs: number; style?: StyleProp<TextStyle> }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <Text accessibilityLabel="Current time" style={[{ fontVariant: ['tabular-nums'] }, style]}>
      {formatClock(serverNow(offsetMs))}
    </Text>
  );
}
