import { Link, type Href } from 'expo-router';
import { Children, type ReactNode } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { BrandBand } from './BrandBand';
import { Button, ease, type PressState } from './form';
import { Icon, type IconName } from './Icon';
import { breakpoint, color, hairline, radius, space, touch, type, width } from './theme';

// Avatar is not re-exported: it loads photos, and importing Firebase from here would pull it into every screen.
export { ConfirmSheet } from './ConfirmSheet';
export { Icon, type IconName } from './Icon';
export { LiveRegion } from './LiveRegion';
export { CardSkeleton, Skeleton, SkeletonGroup, SkeletonRows } from './Skeleton';
export { Stat, StatusBadge, TextTab, TextTabs, type BadgeStatus } from './Status';

/** True on a window wide enough for the two-column layouts (a desktop browser, or a tablet). */
export function useWide() {
  return useWindowDimensions().width >= breakpoint;
}

/** Keeps content clear of a notch in the home-screen app. `base` is the normal top padding. */
const safeTop = (base: number) => (Platform.OS === 'web' ? ({ paddingTop: `calc(${base}px + env(safe-area-inset-top))` } as object) : { paddingTop: base });
const pageTop = safeTop(space.lg);
const cardTop = safeTop(space.sm);
const bandTop = safeTop(space.sm);

/**
 * A scrolling screen: content in one centred column. `max` is one of the `width` tokens.
 * - `card`: the card screen, on its grey-green ground and with less space around it, so the whole card fits a small phone
 */
export function ScrollPage({ children, max = width.list, gap = space.lg, center, card }: { children: ReactNode; max?: number; gap?: number; center?: boolean; card?: boolean }) {
  return (
    <ScrollView
      style={[styles.fill, card && styles.cardGround]}
      contentContainerStyle={[styles.pageContent, card ? styles.cardContent : styles.scrollEnd, card ? cardTop : pageTop, { maxWidth: max, gap }, center && styles.centered]}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

/** A fixed screen whose list scrolls by itself. `max` is one of the `width` tokens. */
export function Page({ children, max = width.list, gap = space.md, style }: { children: ReactNode; max?: number; gap?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={styles.fill}>
      <View style={[styles.fill, styles.pageContent, pageTop, { maxWidth: max, gap }, style]}>{children}</View>
    </View>
  );
}

/**
 * Two columns on a wide window, one stack on a phone (`side` first).
 * - `side`: the narrow column (a form, filters, totals); `main`: the wide one (a list)
 * - `sideWidth`: px, default 300
 * - `fill`: take the remaining height, for a `main` that scrolls by itself inside a `Page`; no gap above it on a phone
 */
export function TwoColumn({ side, main, sideWidth = 300, fill }: { side: ReactNode; main: ReactNode; sideWidth?: number; fill?: boolean }) {
  const wide = useWide();
  return (
    <View style={[wide ? styles.columns : fill ? styles.stackTight : styles.stack, fill && styles.grow]}>
      <View style={[styles.column, wide && { width: sideWidth }]}>{side}</View>
      <View style={[styles.column, wide && styles.columnMain, fill && styles.columnFill]}>{main}</View>
    </View>
  );
}

const seal = require('../../assets/brand/seal.png');

/**
 * Sign-in, sign-up and the other single-task forms. On a phone: a forest band with the club name
 * above the form. On a wide window a forest panel with the seal fills the left half and the form sits in the right.
 */
export function FormScreen({ title, children, intro }: { title: string; children: ReactNode; intro?: string }) {
  const wide = useWide();
  const form = (
    <View style={[styles.formColumn, wide && styles.formColumnWide]}>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {intro ? <Text style={styles.sub}>{intro}</Text> : null}
      {children}
    </View>
  );
  if (wide) {
    return (
      <View style={styles.splitRow}>
        <View style={styles.brandPanel}>
          <Image source={seal} style={styles.sealLarge} alt="Asian Canadians Association Carleton" />
          <Text style={styles.brandSub}>ACAC membership card</Text>
        </View>
        <ScrollView style={styles.fill} contentContainerStyle={styles.splitForm} keyboardShouldPersistTaps="handled">
          {form}
        </ScrollView>
      </View>
    );
  }
  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.phoneForm} keyboardShouldPersistTaps="handled">
      <BrandBand style={[styles.band, bandTop]} />
      {form}
    </ScrollView>
  );
}

/** The back arrow. For other icons use `Icon`. */
export function Chevron({ size = 20, tint = color.brand }: { size?: number; tint?: string }) {
  return <Icon name="chevron-left" size={size} tint={tint} />;
}

/** Title row at the top of a screen. `back` adds a "Back to ..." link above it; `sub` and `sub2` are quiet lines under it; `right` sits beside it. */
export function ScreenHeader({
  title,
  sub,
  sub2,
  back,
  right,
}: {
  title: string;
  sub?: string;
  sub2?: string;
  back?: { label: string; onPress: () => void };
  right?: ReactNode;
}) {
  return (
    <View>
      {back ? (
        <Pressable accessibilityRole="button" accessibilityLabel={back.label} onPress={back.onPress} style={({ pressed, hovered }: PressState) => [styles.back, ease, (pressed || hovered) && styles.active]}>
          <Chevron />
          <Text style={styles.backText}>{back.label}</Text>
        </Pressable>
      ) : null}
      <View style={styles.titleRow}>
        <View style={styles.titleText}>
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          {sub ? <Text style={styles.sub}>{sub}</Text> : null}
          {sub2 ? <Text style={styles.sub}>{sub2}</Text> : null}
        </View>
        {right}
      </View>
    </View>
  );
}

/** A group heading inside a screen. */
export function SectionTitle({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" aria-level={2} style={styles.section}>
      {children}
    </Text>
  );
}

const TONES = {
  error: { icon: 'warning', bg: color.errorBg, text: color.error },
  warn: { icon: 'warning', bg: color.warningBg, text: color.warning },
  success: { icon: 'check', bg: color.successBg, text: color.successText },
  info: { icon: 'info', bg: color.sunken, text: color.ink },
} as const satisfies Record<string, { icon: IconName; bg: string; text: string }>;

/** A status message with an icon. `tone`: "error" (announced at once), "warn", "success" or "info" (default). */
export function Notice({ tone = 'info', children, style }: { tone?: keyof typeof TONES; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = TONES[tone];
  return (
    <View accessibilityRole={tone === 'error' ? 'alert' : undefined} style={[styles.notice, { backgroundColor: t.bg }, style]}>
      <View style={styles.noticeIcon}>
        <Icon name={t.icon} size={20} tint={t.text} />
      </View>
      <Text style={[styles.noticeText, { color: t.text }]}>{children}</Text>
    </View>
  );
}

/**
 * A slim bar about the app itself, e.g. "Update ready".
 * - `text`
 * - `actionLabel`, `onAction`: the button on the right
 * - `icon`: default "info"
 */
export function Banner({
  text,
  actionLabel,
  onAction,
  icon = 'info',
  style,
}: {
  text: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View accessibilityLiveRegion="polite" style={[styles.banner, style]}>
      <Icon name={icon} size={20} tint={color.onDark} />
      <Text style={styles.bannerText}>{text}</Text>
      {actionLabel && onAction ? (
        <Pressable accessibilityRole="button" accessibilityLabel={actionLabel} onPress={onAction} style={({ pressed, hovered }: PressState) => [styles.bannerButton, ease, (pressed || hovered) && styles.bannerButtonOn]}>
          <Text style={styles.bannerAction}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** A navigation link: underlined, brand colour, 44px tall. For a full-width line use `MenuRow`. */
export function TextLink({ href, children, align = 'center' }: { href: Href; children: string; align?: 'center' | 'flex-start' }) {
  return (
    <Link href={href} style={[styles.link, { textAlign: align === 'center' ? 'center' : 'left' }]}>
      {children}
    </Link>
  );
}

/** A text-only action that is not navigation (Not now, Sign out). Same as `<Button variant="quiet">`, plus other tones: "muted", and "tool" for the end of a tool row above a list. */
export function TextButton({ label, onPress, tone = 'brand' }: { label: string; onPress: () => void; tone?: 'brand' | 'muted' | 'tool' }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed, hovered }: PressState) => [styles.textButton, tone === 'tool' && styles.textButtonTool, ease, (pressed || hovered) && styles.active]}
    >
      <Text style={[styles.textButtonText, tone === 'muted' && styles.textButtonMuted, tone === 'tool' && styles.textButtonSmall]}>{label}</Text>
    </Pressable>
  );
}

/** `MenuRow`s in one bordered white box, with a hairline between them. */
export function MenuGroup({ children }: { children: ReactNode }) {
  return (
    <View style={styles.group}>
      {Children.toArray(children).map((row, i) => (
        <View key={i} style={i > 0 && styles.groupLine}>
          {row}
        </View>
      ))}
    </View>
  );
}

/**
 * One line of a `MenuGroup`. Give it `href` to navigate (a real link) or `onPress` for an action.
 * - `label`
 * - `hint`: a quiet second line
 */
export function MenuRow({ label, href, onPress, hint }: { label: string; href?: Href; onPress?: () => void; hint?: string }) {
  // The look is on an inner view because Link's `asChild` drops a style function on its child.
  const row = (
    <Pressable accessibilityRole={href ? 'link' : 'button'} accessibilityLabel={hint ? `${label}. ${hint}` : label} onPress={onPress}>
      {({ pressed, hovered }: PressState) => (
        <View style={[styles.menuRow, ease, (pressed || hovered) && styles.active]}>
          <View style={styles.rowText}>
            <Text style={styles.menuLabel}>{label}</Text>
            {hint ? <Text style={styles.rowMeta}>{hint}</Text> : null}
          </View>
          {href ? <Icon name="chevron-right" size={18} tint={color.muted} /> : null}
        </View>
      )}
    </Pressable>
  );
  return href ? (
    <Link href={href} asChild>
      {row}
    </Link>
  ) : (
    row
  );
}

/**
 * One row of a work list: a primary line, a quieter second line. Rows are divided by a hairline, not boxed.
 * - `leading`: an icon, inside the tap target
 * - `status`: a `StatusBadge` or value on the right, inside the tap target
 * - `trailing`: a separate control on the right, such as a button, beside the tap target
 * - `chevron`: shows that the row opens something
 */
export function ListRow({
  title,
  meta,
  leading,
  status,
  trailing,
  chevron,
  onPress,
  accessibilityLabel,
  children,
}: {
  title: string;
  meta?: ReactNode;
  leading?: ReactNode;
  status?: ReactNode;
  trailing?: ReactNode;
  chevron?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  children?: ReactNode;
}) {
  const content = (
    <>
      {leading}
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{title}</Text>
        {meta ? <Text style={styles.rowMeta}>{meta}</Text> : null}
        {children}
      </View>
      {status ? <View>{status}</View> : null}
      {chevron ? <Icon name="chevron-right" size={18} tint={color.muted} /> : null}
    </>
  );
  return (
    <View style={styles.row}>
      {onPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          onPress={onPress}
          style={({ pressed, hovered }: PressState) => [styles.rowMain, ease, (pressed || hovered) && styles.active]}
        >
          {content}
        </Pressable>
      ) : (
        <View style={styles.rowMain}>{content}</View>
      )}
      {trailing ? <View style={styles.rowTrailing}>{trailing}</View> : null}
    </View>
  );
}

/** Flags inside a row's second line, e.g. "Hidden". Amber and heavier. For a member's state use `StatusBadge`. */
export function Flag({ children }: { children: string }) {
  return <Text style={styles.flag}>{children}</Text>;
}

/** One quiet line where a list would be. For a whole empty screen use `EmptyState`. */
export function EmptyNote({ children }: { children: string }) {
  return <Text style={styles.empty}>{children}</Text>;
}

/**
 * Fills an empty list or screen.
 * - `icon`, `title`
 * - `hint`: what to do about it
 * - `actionLabel`, `onAction`: an optional button
 */
export function EmptyState({ icon, title, hint, actionLabel, onAction }: { icon: IconName; title: string; hint?: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <View style={styles.emptyState}>
      <Icon name={icon} size={28} tint={color.muted} />
      <Text style={styles.emptyTitle}>{title}</Text>
      {hint ? <Text style={styles.emptyHint}>{hint}</Text> : null}
      {actionLabel && onAction ? <Button label={actionLabel} variant="secondary" onPress={onAction} style={styles.emptyAction} /> : null}
    </View>
  );
}

/** Nothing to show because there is no connection. The live lists fill in by themselves later, so there is no Retry. */
export function OfflineState() {
  return <EmptyState icon="offline" title="No connection" hint="This loads by itself when you're back online." />;
}

/** Above data that was read before the connection went. */
export function OfflineBanner() {
  return <Banner icon="offline" text="No connection. This may be out of date." />;
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: color.paper },
  centered: { justifyContent: 'center' },
  pageContent: { flexGrow: 1, width: '100%', alignSelf: 'center', paddingHorizontal: space.lg, paddingVertical: space.xl },
  cardGround: { backgroundColor: color.page },
  cardContent: { paddingHorizontal: space.md, paddingBottom: space.lg },
  scrollEnd: { paddingBottom: space.xxl }, // so the last control clears the tab bar
  active: { backgroundColor: color.hover },

  stack: { gap: space.lg },
  stackTight: { gap: 0 }, // the list below brings its own first line
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: space.xxxl },
  grow: { flex: 1 },
  column: { gap: space.md },
  columnMain: { flex: 1 },
  columnFill: { flex: 1, alignSelf: 'stretch' },

  phoneForm: { flexGrow: 1 },
  band: { paddingBottom: space.sm },
  formColumn: { width: '100%', maxWidth: width.form, alignSelf: 'center', padding: space.lg, paddingTop: space.xl, gap: space.lg },
  formColumnWide: { padding: 0, paddingTop: 0 },

  splitRow: { flex: 1, flexDirection: 'row', backgroundColor: color.paper },
  brandPanel: { flex: 1, backgroundColor: color.forest, overflow: 'hidden', alignItems: 'flex-start', justifyContent: 'center', padding: space.xxxl, gap: space.md },
  sealLarge: { width: 240, height: 240, marginBottom: space.lg },
  brandSub: { ...type.title, color: color.onDark },
  splitForm: { flexGrow: 1, justifyContent: 'center', padding: space.xxxl },

  back: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: touch, alignSelf: 'flex-start', marginLeft: -space.sm, paddingHorizontal: space.sm, borderRadius: radius.sm },
  backText: { ...type.bodyStrong, color: color.brand },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  titleText: { flex: 1, gap: space.xxs },
  title: { ...type.title, color: color.ink },
  sub: { ...type.body, color: color.muted },
  section: { ...type.heading, color: color.ink, marginTop: space.md },

  notice: { flexDirection: 'row', gap: space.sm, borderRadius: radius.md, padding: space.md },
  noticeIcon: { height: type.body.lineHeight, justifyContent: 'center' },
  noticeText: { ...type.body, flex: 1 },

  banner: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: color.ink, borderRadius: radius.md, paddingLeft: space.md, paddingRight: space.xs, minHeight: touch },
  bannerText: { ...type.body, color: color.onDark, flex: 1, paddingVertical: space.sm },
  bannerButton: { minHeight: touch, minWidth: touch, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.md, borderRadius: radius.sm },
  bannerButtonOn: { backgroundColor: 'rgba(255,255,255,0.14)' },
  bannerAction: { ...type.bodyStrong, color: color.onDark, textDecorationLine: 'underline' },

  link: { ...type.bodyStrong, color: color.brand, textDecorationLine: 'underline', paddingVertical: space.md, minHeight: touch },
  textButton: { minHeight: touch, justifyContent: 'center', paddingHorizontal: space.sm, alignSelf: 'center', borderRadius: radius.sm },
  textButtonText: { ...type.bodyStrong, color: color.brand },

  textButtonTool: { marginRight: -space.sm }, // its words line up with the edge of the page
  textButtonSmall: { ...type.tabStrong },
  textButtonMuted: { ...type.body, color: color.muted },

  group: { backgroundColor: color.surface, borderWidth: hairline, borderColor: color.lineCard, borderRadius: radius.lg, overflow: 'hidden' },
  groupLine: { borderTopWidth: hairline, borderTopColor: color.line },
  menuRow: { minHeight: touch, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.card, paddingVertical: space.xs },
  menuLabel: { ...type.body, color: color.ink },

  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderBottomWidth: hairline, borderBottomColor: color.line },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, paddingVertical: space.sm, paddingHorizontal: space.sm, marginHorizontal: -space.sm },
  rowText: { flex: 1 },
  rowTitle: { ...type.bodyStrong, color: color.ink },
  rowMeta: { ...type.small, color: color.muted },
  rowTrailing: { alignItems: 'flex-end' },
  flag: { ...type.smallStrong, color: color.warning },

  empty: { ...type.body, color: color.muted, paddingVertical: space.lg },
  emptyState: { alignItems: 'center', paddingVertical: space.xxl, paddingHorizontal: space.lg, gap: space.xs },
  emptyTitle: { ...type.lead, color: color.ink, textAlign: 'center', marginTop: space.xs },
  emptyHint: { ...type.body, color: color.muted, textAlign: 'center', maxWidth: 320 },
  emptyAction: { marginTop: space.md },
});
