import { useEffect, useId, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { width } from '@/ui/theme';
import { useReducedMotion } from '@/ui/useReducedMotion';

const SWEEP_MS = 2600;
const PAUSE_MS = 2800;
const BAND = 220;

/** Drives the sheen: 0 to 1 across the card, then a pause. Null when it should not move at all. */
export function useSheen(on: boolean): Animated.Value | null {
  const reduced = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(0));
  const run = on && !reduced;
  useEffect(() => {
    if (!run) return;
    progress.setValue(0);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(progress, { toValue: 1, duration: SWEEP_MS, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
        Animated.delay(PAUSE_MS),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [run, progress]);
  return run ? progress : null;
}

/**
 * A soft band of light that fades out on both sides. It fills its parent (which needs overflow hidden) and only
 * lights what is drawn before it, so put it behind the photo and text.
 */
export function Shimmer({ progress, tint, strength, testID }: { progress: Animated.Value; tint: string; strength: number; testID?: string }) {
  const id = `sheen${useId().replace(/\W/g, '')}`;
  const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [-BAND * 1.5, width.card + BAND * 0.5] });
  return (
    <View testID={testID} aria-hidden pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[styles.band, { transform: [{ translateX }, { skewX: '-18deg' }] }]}>
        <Svg width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={tint} stopOpacity={0} />
              <Stop offset="0.5" stopColor={tint} stopOpacity={strength} />
              <Stop offset="1" stopColor={tint} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${id})`} />
        </Svg>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  band: { position: 'absolute', top: 0, bottom: 0, left: 0, width: BAND },
});
