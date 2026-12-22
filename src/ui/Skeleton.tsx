import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import { color, hairline, radius, space, width as widths } from './theme';
import { useReducedMotion } from './useReducedMotion';

/** One grey block standing in for content. Put it in a `SkeletonGroup`. `width`, `height`, `round` (corner radius). */
export function Skeleton({ width = '100%', height = 16, round = radius.sm, style }: { width?: DimensionValue; height?: DimensionValue; round?: number; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.block, { width, height, borderRadius: round }, style]} />;
}

/**
 * Fades its blocks gently together and tells screen readers that something is loading. Still under reduced motion.
 * - `label`: what is loading, default "Loading"
 */
export function SkeletonGroup({ label = 'Loading', children, style }: { label?: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const [fade] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduced) return;
    const to = (toValue: number) => Animated.timing(fade, { toValue, duration: 800, easing: Easing.inOut(Easing.ease), useNativeDriver: false });
    const loop = Animated.loop(Animated.sequence([to(0.55), to(1)]));
    loop.start();
    return () => {
      loop.stop();
      fade.setValue(1);
    };
  }, [reduced, fade]);
  return (
    <Animated.View accessible accessibilityRole="progressbar" accessibilityLabel={label} style={[style, { opacity: fade }]}>
      {children}
    </Animated.View>
  );
}

/** Placeholder for a list of people. `rows` (default 6), `avatar` (default true), `label`. */
export function SkeletonRows({ rows = 6, avatar = true, label = 'Loading list' }: { rows?: number; avatar?: boolean; label?: string }) {
  return (
    <SkeletonGroup label={label}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={styles.row}>
          {avatar ? <Skeleton width={40} height={40} round={20} /> : null}
          <View style={styles.rowText}>
            <Skeleton width={i % 2 ? '45%' : '60%'} height={16} />
            <Skeleton width={i % 2 ? '70%' : '55%'} height={12} />
          </View>
        </View>
      ))}
    </SkeletonGroup>
  );
}

/** Placeholder with the same shape and height as the membership card. */
export function CardSkeleton({ label = 'Loading your card' }: { label?: string }) {
  return (
    <SkeletonGroup label={label} style={styles.card}>
      <View style={styles.cardLine}>
        <Skeleton width={36} height={36} round={18} />
        <Skeleton width={96} height={20} />
      </View>
      <View style={styles.cardLine}>
        <Skeleton width={114} height={152} round={radius.md} />
        <View style={styles.cardText}>
          <Skeleton width="85%" height={28} />
          <Skeleton width="50%" height={16} />
          <Skeleton height={52} style={styles.cardStatus} />
        </View>
      </View>
      <Skeleton width="60%" height={20} />
      <Skeleton width={200} height={200} round={radius.md} style={styles.cardQr} />
    </SkeletonGroup>
  );
}

const styles = StyleSheet.create({
  block: { backgroundColor: color.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, borderBottomWidth: hairline, borderBottomColor: color.line },
  rowText: { flex: 1, gap: space.sm },
  card: { width: '100%', maxWidth: widths.card, minHeight: 486, alignSelf: 'center', backgroundColor: color.sunken, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  cardLine: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  cardText: { flex: 1, alignSelf: 'stretch', gap: space.sm },
  cardStatus: { marginTop: 'auto' },
  cardQr: { alignSelf: 'center' },
});
