import { Link, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { color, font, radius, space, touch, type, width } from './theme';

/** True on a window wide enough for the two-column layouts (a desktop browser, or a tablet). */
export function useWide() {
  return useWindowDimensions().width >= width.wide;
}

/** Keeps content clear of a notch in the home-screen app. 24px is the normal top padding. */
const safeTop = Platform.OS === 'web' ? ({ paddingTop: 'calc(24px + env(safe-area-inset-top))' } as object) : null;
const safeTopBand = Platform.OS === 'web' ? ({ paddingTop: 'calc(12px + env(safe-area-inset-top))' } as object) : null;

/** A scrolling screen: paper ground, content in one centred column. */
export function ScrollPage({ children, max = width.list, gap = space.lg, center }: { children: ReactNode; max?: number; gap?: number; center?: boolean }) {
  return (
    <ScrollView style={styles.fill} contentContainerStyle={[styles.pageContent, safeTop, { maxWidth: max, gap }, center && styles.centered]} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

/** A fixed screen whose list scrolls by itself. */
export function Page({ children, max = width.list, gap = space.md, style }: { children: ReactNode; max?: number; gap?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={styles.fill}>
      <View style={[styles.fill, styles.pageContent, safeTop, { maxWidth: max, gap }, style]}>{children}</View>
    </View>
  );
}

const seal = require('../../assets/brand/seal.png');

/**
 * Sign-in, sign-up and the other single-task forms. On a phone: a jade band with the club seal above the form.
 * On a wide window: the seal and club name fill the left half and the form sits in the right.
 */
export function FormScreen({ title, children, intro }: { title: string; children: ReactNode; intro?: string }) {
  const wide = useWide();
  const form = (
    <View style={[styles.formColumn, wide && styles.formColumnWide]}>
      <Text accessibilityRole="header" style={styles.formTitle}>
        {title}
      </Text>
      {intro ? <Text style={styles.intro}>{intro}</Text> : null}
      {children}
    </View>
  );
  if (wide) {
    return (
      <View style={styles.splitRow}>
        <View style={styles.brandPanel}>
          <Image source={seal} style={styles.sealLarge} alt="" />
          <Text style={styles.brandName}>Asian Canadians Association Carleton</Text>
          <Text style={styles.brandSub}>Membership card</Text>
        </View>
        <ScrollView style={styles.fill} contentContainerStyle={styles.splitForm}>
          {form}
        </ScrollView>
      </View>
    );
  }
  return (
    <ScrollView style={styles.fill} contentContainerStyle={styles.phoneForm} keyboardShouldPersistTaps="handled">
      <View style={[styles.band, safeTopBand]}>
        <Image source={seal} style={styles.sealSmall} alt="" />
        <View style={styles.bandText}>
          <Text style={styles.bandName}>ACAC</Text>
          <Text style={styles.bandSub}>Asian Canadians Association Carleton</Text>
        </View>
      </View>
      {form}
    </ScrollView>
  );
}

export function Chevron({ size = 18, tint = color.forest }: { size?: number; tint?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 18 18">
      <Path d="M11 3.5 5.5 9l5.5 5.5" stroke={tint} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

/** Title row at the top of a screen. `back` adds a "Back to ..." link above it. */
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
    <View style={styles.header}>
      {back ? (
        <Pressable accessibilityRole="button" accessibilityLabel={back.label} onPress={back.onPress} style={styles.back}>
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
  error: { bar: color.bad, bg: color.badBg, text: color.bad },
  info: { bar: color.good, bg: color.goodBg, text: color.forest },
  warn: { bar: color.warn, bg: color.warnBg, text: color.warn },
} as const;

/** A status message: error, confirmation or warning. A bar and a tint, not just a text colour. */
export function Notice({ tone = 'info', children, style }: { tone?: keyof typeof TONES; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = TONES[tone];
  return (
    <View
      accessibilityRole={tone === 'error' ? 'alert' : undefined}
      style={[styles.notice, { backgroundColor: t.bg, borderLeftColor: t.bar }, style]}
    >
      <Text style={[styles.noticeText, { color: t.text }]}>{children}</Text>
    </View>
  );
}

/** A navigation link: underlined, brand colour, 48px tall. */
export function TextLink({ href, children, align = 'center', row }: { href: Href; children: string; align?: 'center' | 'flex-start'; row?: boolean }) {
  return (
    <Link href={href} style={[styles.link, row && styles.linkRow, { textAlign: align === 'center' ? 'center' : 'left' }]}>
      {children}
    </Link>
  );
}

/** A text-only action that is not navigation (Not now, Sign out). */
export function TextButton({ label, onPress, tone = 'brand', row }: { label: string; onPress: () => void; tone?: 'brand' | 'muted'; row?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.textButton, row && styles.buttonRow]}>
      <Text style={[styles.textButtonText, tone === 'muted' && { color: color.muted }, row && styles.buttonRowText]}>{label}</Text>
    </Pressable>
  );
}

/**
 * One row of a work list: a primary line, a quieter second line, an optional right-hand value. Rows are
 * divided by a hairline, not boxed, and the whole row is the tap target.
 */
export function ListRow({
  title,
  meta,
  trailing,
  onPress,
  accessibilityLabel,
  children,
}: {
  title: string;
  meta?: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
  children?: ReactNode;
}) {
  const text = (
    <>
      <Text style={styles.rowTitle}>{title}</Text>
      {meta ? <Text style={styles.rowMeta}>{meta}</Text> : null}
      {children}
    </>
  );
  // The tap target is the text area; a trailing control sits beside it, never inside another button.
  return (
    <View style={styles.row}>
      {onPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          onPress={onPress}
          style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [styles.rowMain, styles.rowPress, (pressed || hovered) && styles.rowActive]}
        >
          {text}
        </Pressable>
      ) : (
        <View style={styles.rowMain}>{text}</View>
      )}
      {trailing ? <View style={styles.rowTrailing}>{trailing}</View> : null}
    </View>
  );
}

/** Flags inside a row's second line, e.g. "Photo pending". Bold and amber, so it reads without a pill. */
export function Flag({ children }: { children: string }) {
  return <Text style={styles.flag}>{children}</Text>;
}

/** Style for the selfie preview on sign-up, finish-setup and new-photo. */
export const selfiePreview = { width: 168, height: 168, borderRadius: radius.lg, backgroundColor: color.line } as const;

export function EmptyNote({ children }: { children: string }) {
  return <Text style={styles.empty}>{children}</Text>;
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: color.paper },
  centered: { justifyContent: 'center' },
  pageContent: { flexGrow: 1, width: '100%', alignSelf: 'center', paddingHorizontal: space.lg, paddingVertical: space.xl },

  phoneForm: { flexGrow: 1, backgroundColor: color.paper },
  band: { backgroundColor: color.seal, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md },
  sealSmall: { width: 64, height: 64, borderRadius: 32 },
  bandText: { flex: 1 },
  bandName: { fontFamily: font.bold, fontSize: 26, lineHeight: 28, color: color.onSeal },
  bandSub: { ...type.small, color: color.onSeal },
  formColumn: { width: '100%', maxWidth: width.form, alignSelf: 'center', padding: space.lg, paddingTop: space.xl, gap: space.lg },
  formColumnWide: { padding: 0 },
  formTitle: { ...type.title, fontSize: 32, lineHeight: 36, color: color.ink },
  intro: { ...type.body, color: color.muted },

  splitRow: { flex: 1, flexDirection: 'row', backgroundColor: color.paper },
  brandPanel: { flex: 1, backgroundColor: color.seal, alignItems: 'flex-start', justifyContent: 'center', padding: 72, gap: space.md },
  sealLarge: { width: 280, height: 280, borderRadius: 140, marginBottom: space.lg },
  brandName: { fontFamily: font.bold, fontSize: 44, lineHeight: 46, color: color.onSeal, letterSpacing: -0.6, maxWidth: 460 },
  brandSub: { ...type.heading, color: color.onSeal },
  splitForm: { flexGrow: 1, justifyContent: 'center', padding: 56 },

  header: { gap: space.sm },
  back: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: touch - 4, alignSelf: 'flex-start', marginLeft: -space.xs, paddingRight: space.sm },
  backText: { ...type.bodyStrong, color: color.forest },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md },
  titleText: { flex: 1, gap: 2 },
  title: { ...type.title, color: color.ink },
  sub: { ...type.body, color: color.muted },
  section: { ...type.heading, color: color.ink, marginTop: space.md },

  notice: { borderLeftWidth: 5, borderRadius: radius.sm, paddingVertical: space.md, paddingHorizontal: space.md + 2 },
  noticeText: { ...type.bodyStrong },

  link: { ...type.bodyStrong, color: color.brand, textDecorationLine: 'underline', paddingVertical: 13 },
  linkRow: { ...type.lead, color: color.ink, textDecorationLine: 'none', paddingVertical: space.lg, borderBottomWidth: StyleSheet.hairlineWidth * 2, borderBottomColor: color.line, width: '100%' },
  textButton: { minHeight: touch, justifyContent: 'center', paddingHorizontal: space.sm, alignSelf: 'center' },
  buttonRow: { alignSelf: 'stretch', minHeight: 0, paddingHorizontal: 0, paddingVertical: space.lg, borderBottomWidth: StyleSheet.hairlineWidth * 2, borderBottomColor: color.line },
  buttonRowText: { ...type.lead, color: color.ink, textDecorationLine: 'none' },
  textButtonText: { ...type.bodyStrong, color: color.brand, textDecorationLine: 'underline' },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 64,
    borderBottomWidth: StyleSheet.hairlineWidth * 2,
    borderBottomColor: color.line,
  },
  rowActive: { backgroundColor: color.hover },
  rowMain: { flex: 1, gap: 1, justifyContent: 'center', paddingVertical: space.sm + 2, paddingHorizontal: space.sm, marginHorizontal: -space.sm, alignSelf: 'stretch' },
  rowPress: { minHeight: 64 },
  rowTitle: { ...type.lead, color: color.ink },
  rowMeta: { ...type.small, color: color.muted },
  rowTrailing: { alignItems: 'flex-end' },
  flag: { ...type.smallStrong, color: color.warn },
  empty: { ...type.body, color: color.muted, paddingVertical: space.lg, paddingHorizontal: space.sm },
});
