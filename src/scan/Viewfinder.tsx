import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { color, radius, space, type } from '@/ui/theme';

const HINT = "Point at the member's QR code";
const CORNERS = 'M2 24V10a8 8 0 0 1 8-8h14M76 2h14a8 8 0 0 1 8 8v14M98 76v14a8 8 0 0 1-8 8H76M24 98H10a8 8 0 0 1-8-8V76';

/**
 * The frame around the camera.
 * - `children`: the scanner, or `CameraError`
 * - `aim`: show where to hold the code and what to do; off when there is no picture
 * - `error`: said in place of the hint
 */
export function Viewfinder({ children, aim, error }: { children: ReactNode; aim: boolean; error?: string | null }) {
  return (
    <View style={styles.frame}>
      {children}
      {aim ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.overlay]}>
          <Svg aria-hidden width={220} height={220} viewBox="0 0 100 100" fill="none" stroke={color.white} strokeWidth={1.75} strokeLinecap="round">
            <Path d={CORNERS} />
          </Svg>
          <View accessibilityRole={error ? 'alert' : undefined} style={[styles.hint, !!error && styles.hintError]}>
            <Text style={styles.hintText}>{error ?? HINT}</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, minHeight: 280, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: color.black },
  overlay: { alignItems: 'center', justifyContent: 'center' },
  hint: { position: 'absolute', bottom: space.md, maxWidth: '92%', backgroundColor: color.scrim, borderRadius: radius.sm, paddingHorizontal: space.md, paddingVertical: space.xs },
  hintError: { backgroundColor: color.error },
  hintText: { ...type.bodyStrong, color: color.onDark, textAlign: 'center' },
});
