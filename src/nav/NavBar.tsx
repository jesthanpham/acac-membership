import { usePathname, useRouter, type Href } from 'expo-router';
import { Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { UpdateBar } from '@/pwa/UpdateBar';
import { useAutoUpdate } from '@/pwa/useAutoUpdate';
import { Icon } from '@/ui/Icon';
import { color, hairline, radius, space, touch, type } from '@/ui/theme';
import { TABS, tabFor, type TabItem } from './tabs';

type Insets = { top: number; bottom: number; left: number };

/** `base` plus the safe area. The web reads it from CSS, which is right from the first paint. */
const inset = (base: number, side: keyof Insets, insets: Insets) =>
  (Platform.OS === 'web' ? `calc(${base}px + env(safe-area-inset-${side}))` : base + insets[side]) as number;

/**
 * The bottom bar on a phone, or the side rail on a wide window. Members have a single tab, so without `tabs`
 * this only makes room for the update bar. `more`: the More tab too, which only owners need.
 */
export function NavBar({ tabs, more, wide, insets }: { tabs: boolean; more: boolean; wide: boolean; insets: Insets }) {
  const router = useRouter();
  const pathname = usePathname();
  const showUpdate = useAutoUpdate(!tabs);
  const active = tabFor(pathname);

  if (!tabs) {
    if (!showUpdate) return null;
    return (
      <View style={{ backgroundColor: color.ink, paddingBottom: inset(0, 'bottom', insets) }}>
        <UpdateBar />
      </View>
    );
  }

  const open = (item: TabItem) => {
    const href = item.href as Href;
    const sameStack = active !== null && (active === 'card') === (item.key === 'card');
    // Within a stack, go back to the tab's first screen if it is already open instead of piling up copies.
    if (sameStack) router.dismissTo(href);
    else router.navigate(href, { dangerouslySingular: true });
  };

  const items = TABS.filter((item) => more || item.key !== 'more').map((item) => {
    const selected = item.key === active;
    const tint = selected ? color.forest : color.muted;
    return (
      <Pressable
        key={item.key}
        role="tab"
        aria-label={item.label}
        aria-selected={selected}
        onPress={() => open(item)}
        style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
          wide ? styles.railItem : styles.barItem,
          wide && (selected || pressed || hovered) && styles.railItemActive,
        ]}
      >
        <Icon name={item.icon} size={22} tint={tint} />
        <Text numberOfLines={1} style={[wide ? styles.railLabel : selected ? styles.barLabelOn : styles.barLabel, { color: tint }]}>
          {item.label}
        </Text>
      </Pressable>
    );
  });

  if (wide) {
    const edges: ViewStyle = { paddingTop: inset(space.xl, 'top', insets), paddingLeft: inset(space.md, 'left', insets) };
    return (
      <View style={[styles.rail, edges]}>
        <View role="tablist" style={styles.railItems}>
          {items}
        </View>
        {showUpdate ? (
          <View style={styles.railUpdate}>
            <UpdateBar />
          </View>
        ) : null}
      </View>
    );
  }
  return (
    <View>
      {showUpdate ? <UpdateBar /> : null}
      <View role="tablist" style={[styles.bar, { paddingBottom: inset(0, 'bottom', insets) }]}>
        {items}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', backgroundColor: color.surface, borderTopWidth: hairline, borderTopColor: color.lineCard, paddingHorizontal: space.sm },
  barItem: { flex: 1, minHeight: 60, alignItems: 'center', justifyContent: 'center', gap: space.xxs },
  barLabel: { ...type.tiny },
  barLabelOn: { ...type.tinyStrong },

  rail: { width: 220, backgroundColor: color.surface, borderRightWidth: hairline, borderRightColor: color.line, paddingRight: space.md, paddingBottom: space.md, justifyContent: 'space-between' },
  railItems: { gap: space.xs },
  railItem: { minHeight: touch, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, borderRadius: radius.md },
  railItemActive: { backgroundColor: color.hover },
  railLabel: { ...type.bodyStrong },
  railUpdate: { borderRadius: radius.md, overflow: 'hidden' },
});
