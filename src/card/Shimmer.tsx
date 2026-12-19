import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import { color } from '@/ui/theme';

/** A looping light sweep over its parent. Stops under reduced motion. Parent needs overflow hidden. */
export function Shimmer({ width = 360 }: { width?: number }) {
  const [x] = useState(() => new Animated.Value(0));
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let live = true;
    Promise.resolve(AccessibilityInfo.isReduceMotionEnabled?.())
      .then((r) => live && setReduced(!!r))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(
      Animated.timing(x, { toValue: 1, duration: 2200, easing: Easing.linear, useNativeDriver: Platform.OS !== 'web' }),
    );
    loop.start();
    return () => loop.stop();
  }, [reduced, x]);

  if (reduced) return null;
  const translateX = x.interpolate({ inputRange: [0, 1], outputRange: [-width, width * 1.5] });
  return (
    <View testID="shimmer" pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[styles.band, { transform: [{ translateX }, { skewX: '-20deg' }] }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  band: { position: 'absolute', top: -20, bottom: -20, width: 110, backgroundColor: color.shimmer },
});
