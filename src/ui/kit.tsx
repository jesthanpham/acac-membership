import { Link, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { Button, ease, type PressState } from './form';
import { Icon, type IconName } from './Icon';
import { breakpoint, color, hairline, radius, shadow, space, touch, type, width } from './theme';

// Avatar is not re-exported: it loads photos, and importing Firebase from here would pull it into every screen.
export { ConfirmSheet } from './ConfirmSheet';
export { Icon, type IconName } from './Icon';
export { CardSkeleton, Skeleton, SkeletonGroup, SkeletonRows } from './Skeleton';
export { Chip, Stat, StatusBadge, type BadgeStatus } from './Status';

/** True on a window wide enough for the two-column layouts (a desktop browser, or a tablet). */
export function useWide() {
  return useWindowDimensions().width >= breakpoint;
}

/** Keeps content clear of a notch in the home-screen app. 24px is the normal top padding. */
const safeTop = Platform.OS === 'web' ? ({ paddingTop: 'calc(24px + env(safe-area-inset-top))' } as object) : null;
const safeTopBand = Platform.OS === 'web' ? ({ paddingTop: 'calc(16px + env(safe-area-inset-top))' } as object) : null;

/** A scrolling screen: paper ground, content in one centred column. `max` is one of the `width` tokens. */
export function ScrollPage({ children, max = width.list, gap = space.lg, center }: { children: ReactNode; max?: number; gap?: number; center?: boolean }) {
  return (
    <ScrollView style={styles.fill} contentContainerStyle={[styles.pageContent, safeTop, { maxWidth: max, gap }, center && styles.centered]} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

/** A fixed screen whose list scrolls by itself. `max` is one of the `width` tokens. */
export function Page({ children, max = width.list, gap = space.md, style }: { children: ReactNode; max?: number; gap?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={styles.fill}>
      <View style={[styles.fill, styles.pageContent, safeTop, { maxWidth: max, gap }, style]}>{children}</View>
    </View>
  );
}

/**
 * Two columns on a wide window, one stack on a phone (`side` first).
 * - `side`: the narrow column (a form, filters, totals); `main`: the wide one (a list)
 * - `sideWidth`: px, default 300
 * - `fill`: take the remaining height, for a `main` that scrolls by itself inside a `Page`
 */
export function TwoColumn({ side, main, sideWidth = 300, fill }: { side: ReactNode; main: ReactNode; sideWidth?: number; fill?: boolean }) {
  const wide = useWide();
  return (
    <View style={[wide ? styles.columns : styles.stack, fill && styles.grow]}>
      <View style={[styles.column, wide && { width: sideWidth }]}>{side}</View>
      <View style={[styles.column, wide && styles.columnMain, fill && styles.columnFill]}>{main}</View>
    </View>
  );
}

const seal = require('../../assets/brand/seal.png');
const sealMark = require('../../assets/brand/seal-mark.png');
const ground = require('../../assets/brand/card-ground.jpg');

/**
 * Sign-in, sign-up and the other single-task forms. On a phone: a band of the card's artwork with the club name
 * above the form. On a wide window the artwork and seal fill the left half and the form sits in the right.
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
          <Image source={ground} style={styles.cover} resizeMode="cover" alt="" />
          <Image source={seal} style={styles.sealLarge} alt="" />
          <Text style={styles.brandName}>Asian Canadians Association Carleton</Text>
          <Text style={styles.brandSub}>Membership card</Text>
        </View>
        <ScrollView style={styles.fill} contentContainerStyle={styles.splitForm} keyboardShouldPersistTaps="handled">
          {form}
        </ScrollView>
      </View>
    );
  }
  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.phoneForm} keyboardShouldPersistTaps="handled">
      <View style={[styles.band, safeTopBand]}>
        <Image source={ground} style={styles.cover} resizeMode="cover" alt="" />
        <Image source={sealMark} style={styles.sealSmall} alt="" />
        <View style={styles.bandText}>
          <Text style={styles.bandName}>ACAC</Text>
          <Text style={styles.bandSub}>Asian Canadians Association Carleton</Text>
        </View>
      </View>
      {form}
    </ScrollView>
  );
}

/** The back arrow. For other icons use `Icon`. */
export function Chevron({ size = 20, tint = color.brand }: { size?: number; tint?: string }) {
  return <Icon name="chevron-left" size={size} tint={tint} weight={2} />;
}

/** Title row at the top of a screen. `back` adds a "Back to ..." link above it; `right` sits beside the title. */
export function ScreenHeader({
  title,
  sub,
  back,
  right,
}: {
  title: string;
  sub?: string;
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
        </View>
        {right}
      </View>
    </View>
  );
}

/** A group heading inside a screen. */
export function SectionTitle({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" style={styles.section}>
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
        <Icon name={t.icon} size={20} tint={t.text} weight={2} />
      </View>
      <Text style={[styles.noticeText, { color: t.text }]}>{children}</Text>
    </View>
  );
}

/**
 * A slim bar about the app itself, e.g. "Update ready".
 * - `text`
 * - `actionLabel`, `onAction`: the button on the right
 * - `onDismiss`: adds a close button
 * - `icon`: default "info"
 */
export function Banner({
  text,
  actionLabel,
  onAction,
  onDismiss,
  icon = 'info',
  style,
}: {
  text: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss?: () => void;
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
      {onDismiss ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Dismiss" onPress={onDismiss} style={({ pressed, hovered }: PressState) => [styles.bannerButton, ease, (pressed || hovered) && styles.bannerButtonOn]}>
          <Icon name="cross" size={20} tint={color.onDark} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** A navigation link: underlined, brand colour, 48px tall. `row` makes it a full-width line; prefer `MenuRow` for those. */
export function TextLink({ href, children, align = 'center', row }: { href: Href; children: string; align?: 'center' | 'flex-start'; row?: boolean }) {
  return (
    <Link href={href} style={[styles.link, row && styles.linkRow, { textAlign: align === 'center' ? 'center' : 'left' }]}>
      {children}
    </Link>
  );
}

/** A text-only action that is not navigation (Not now, Sign out). Same as `<Button variant="quiet">`, plus a muted tone and `row`. */
export function TextButton({ label, onPress, tone = 'brand', row }: { label: string; onPress: () => void; tone?: 'brand' | 'muted'; row?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed, hovered }: PressState) => [styles.textButton, ease, row && styles.buttonRow, (pressed || hovered) && styles.active]}
    >
      <Text style={[styles.textButtonText, tone === 'muted' && { color: color.muted }, row && styles.buttonRowText]}>{label}</Text>
    </Pressable>
  );
}

/**
 * One line of a settings-style menu. Give it `href` to navigate (a real link) or `onPress` for an action.
 * - `label`
 * - `icon`: leading icon
 * - `hint`: a quiet second line
 * - `trailing`: a badge or value before the chevron
 * - `chevron`: default on for `href`, off for `onPress`
 * - `destructive`: red label and icon
 */
export function MenuRow({
  label,
  href,
  onPress,
  icon,
  hint,
  trailing,
  chevron = !!href,
  destructive,
}: {
  label: string;
  href?: Href;
  onPress?: () => void;
  icon?: IconName;
  hint?: string;
  trailing?: ReactNode;
  chevron?: boolean;
  destructive?: boolean;
}) {
  const tint = destructive ? color.error : color.ink;
  // The look is on an inner view because Link's `asChild` drops a style function on its child.
  const row = (
    <Pressable accessibilityRole={href ? 'link' : 'button'} accessibilityLabel={hint ? `${label}. ${hint}` : label} onPress={onPress}>
      {({ pressed, hovered }: PressState) => (
        <View style={styles.row}>
          <View style={[styles.rowMain, styles.menuRow, ease, (pressed || hovered) && styles.active]}>
            {icon ? <Icon name={icon} size={22} tint={destructive ? color.error : color.brand} /> : null}
            <View style={styles.rowText}>
              <Text style={[styles.menuLabel, { color: tint }]}>{label}</Text>
              {hint ? <Text style={styles.rowMeta}>{hint}</Text> : null}
            </View>
            {trailing}
            {chevron ? <Icon name="chevron-right" size={18} tint={color.muted} weight={2} /> : null}
          </View>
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
 * - `leading`: an `Avatar` or icon, inside the tap target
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
      {chevron ? <Icon name="chevron-right" size={18} tint={color.muted} weight={2} /> : null}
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

/** Style for the selfie preview on sign-up, finish-setup and new-photo. */
export const selfiePreview = { width: 168, height: 168, borderRadius: radius.lg, backgroundColor: color.sunken } as const;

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
      <View style={styles.emptyIcon}>
        <Icon name={icon} size={28} tint={color.brand} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      {hint ? <Text style={styles.emptyHint}>{hint}</Text> : null}
      {actionLabel && onAction ? <Button label={actionLabel} variant="secondary" onPress={onAction} style={styles.emptyAction} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: color.paper },
  centered: { justifyContent: 'center' },
  pageContent: { flexGrow: 1, width: '100%', alignSelf: 'center', paddingHorizontal: space.lg, paddingVertical: space.xl },
  active: { backgroundColor: color.hover },

  stack: { gap: space.lg },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: space.xxxl },
  grow: { flex: 1 },
  column: { gap: space.md },
  columnMain: { flex: 1 },
  columnFill: { flex: 1, alignSelf: 'stretch' },

  cover: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  phoneForm: { flexGrow: 1 },
  band: { backgroundColor: color.forest, overflow: 'hidden', flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.lg },
  sealSmall: { width: 56, height: 56 },
  bandText: { flex: 1 },
  bandName: { ...type.heading, color: color.onDark },
  bandSub: { ...type.small, color: color.mintText },
  formColumn: { width: '100%', maxWidth: width.form, alignSelf: 'center', padding: space.lg, paddingTop: space.xl, gap: space.lg },
  formColumnWide: { padding: 0, paddingTop: 0 },

  splitRow: { flex: 1, flexDirection: 'row', backgroundColor: color.paper },
  brandPanel: { flex: 1, backgroundColor: color.forest, overflow: 'hidden', alignItems: 'flex-start', justifyContent: 'center', padding: space.xxxl, gap: space.md },
  sealLarge: { width: 240, height: 240, marginBottom: space.lg },
  brandName: { ...type.scan, color: color.onDark, maxWidth: 440 },
  brandSub: { ...type.lead, color: color.mintText },
  splitForm: { flexGrow: 1, justifyContent: 'center', padding: space.xxxl },

  back: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: touch, alignSelf: 'flex-start', marginLeft: -space.sm, paddingHorizontal: space.sm, borderRadius: radius.sm },
  backText: { ...type.bodyStrong, color: color.brand },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  titleText: { flex: 1, gap: space.xxs },
  title: { ...type.title, color: color.ink },
  sub: { ...type.body, color: color.muted },
  section: { ...type.heading, color: color.ink, marginTop: space.md },

  notice: { flexDirection: 'row', gap: space.sm, borderRadius: radius.md, padding: space.md },
  noticeIcon: { height: 24, justifyContent: 'center' },
  noticeText: { ...type.body, flex: 1 },

  banner: { ...shadow, flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: color.ink, borderRadius: radius.md, paddingLeft: space.md, paddingRight: space.xs, minHeight: touch },
  bannerText: { ...type.body, color: color.onDark, flex: 1, paddingVertical: space.sm },
  bannerButton: { minHeight: touch, minWidth: touch, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.md, borderRadius: radius.sm },
  bannerButtonOn: { backgroundColor: 'rgba(255,255,255,0.14)' },
  bannerAction: { ...type.bodyStrong, color: color.mint },

  link: { ...type.bodyStrong, color: color.brand, textDecorationLine: 'underline', paddingVertical: space.md },
  linkRow: { ...type.body, color: color.ink, textDecorationLine: 'none', borderBottomWidth: hairline, borderBottomColor: color.line, width: '100%' },
  textButton: { minHeight: touch, justifyContent: 'center', paddingHorizontal: space.sm, alignSelf: 'center', borderRadius: radius.sm },
  textButtonText: { ...type.bodyStrong, color: color.brand },
  buttonRow: { alignSelf: 'stretch', paddingHorizontal: 0, borderRadius: 0, borderBottomWidth: hairline, borderBottomColor: color.line },
  buttonRowText: { ...type.body, color: color.ink },

  menuRow: { minHeight: 56 },
  menuLabel: { ...type.body },

  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderBottomWidth: hairline, borderBottomColor: color.line },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, paddingVertical: space.sm, paddingHorizontal: space.sm, marginHorizontal: -space.sm },
  rowText: { flex: 1 },
  rowTitle: { ...type.lead, color: color.ink },
  rowMeta: { ...type.small, color: color.muted },
  rowTrailing: { alignItems: 'flex-end' },
  flag: { ...type.smallStrong, color: color.warning },

  empty: { ...type.body, color: color.muted, paddingVertical: space.lg },
  emptyState: { alignItems: 'center', paddingVertical: space.xxl, paddingHorizontal: space.lg, gap: space.xs },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: color.photoTint, alignItems: 'center', justifyContent: 'center', marginBottom: space.sm },
  emptyTitle: { ...type.lead, color: color.ink, textAlign: 'center' },
  emptyHint: { ...type.body, color: color.muted, textAlign: 'center', maxWidth: 320 },
  emptyAction: { marginTop: space.md },
});
