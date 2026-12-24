import type { ReactNode } from 'react';
import { View } from 'react-native';
import { space } from './theme';

/**
 * Where a message about what just happened appears. Screen readers only announce a change inside a region that was
 * already there, so keep this mounted and change what is in it.
 * - `gap`: the parent's gap, which the region cancels out while it is empty
 */
export function LiveRegion({ children, gap = space.lg }: { children: ReactNode; gap?: number }) {
  return (
    <View accessibilityLiveRegion="polite" style={children ? null : { marginTop: -gap }}>
      {children}
    </View>
  );
}
