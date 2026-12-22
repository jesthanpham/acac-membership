import { Platform, type TextStyle, type ViewStyle } from 'react-native';

/**
 * The one place for colour, type, spacing, radius and shadow.
 *
 * Forest, jade and brass are the club's colours and never mean anything. Green, amber, red and plum below are
 * status colours and never decorate. The four status fields also differ in lightness, so they can be told apart
 * without seeing hue.
 *
 * Old names that still work but should not be used in new code:
 *   color: good/goodBg (success/successBg), warn/warnBg (warning/warningBg), bad/badBg (error/errorBg),
 *          grey (neutral), member (success), notMember (warningField), seal/onSeal (jade/onJade),
 *          photoEmpty and photoGhost (photoTint), expiredBg and expiredLine (sunken and lineStrong), shimmer (sheen)
 *   type:  name (title), clock (time), button (bodyStrong)
 *   radius: card (lg)
 */
const status = {
  success: '#157a3c', // paid and valid; brighter and yellower than the brand forest
  successBg: '#dcefdc',
  successText: '#0f5c2c', // small green text on successBg
  warning: '#7a4a00', // amber text and icons on light grounds
  warningBg: '#fbeccb',
  warningField: '#f0a92b', // large amber fields; ink text on it
  error: '#b3261e',
  errorHover: '#c62f26',
  errorPressed: '#8c1c16',
  errorBg: '#fae3df',
  duplicate: '#46122f', // plum, much darker than the error red
  neutral: '#454b47', // expired, out of date
} as const;

const brand = {
  forest: '#1f4a3a',
  forestDeep: '#143227',
  jade: '#67a386',
  onJade: '#16211c',
  brass: '#c39a3f',
} as const;

export const color = {
  paper: '#f6f3ec', // app background
  surface: '#ffffff', // inputs, sheets, raised rows
  sunken: '#ebe7dd', // expired card, quiet fills, skeletons
  ink: '#16211c', // body text
  muted: '#5c635f', // secondary text
  line: '#dcd8cd', // hairlines
  lineStrong: '#85867b', // input and secondary button borders, 3:1 on paper and white

  ...brand,
  ...status,
  brand: brand.forest, // primary buttons and links
  brandHover: '#2a5f4b',
  brandPressed: brand.forestDeep,
  mint: '#cfe9d6', // the active band, on forest
  mintText: '#cfe3d8', // quiet text on forest

  disabledBg: '#e2ded3',
  disabledText: '#5c635f',
  hover: '#ece8dd',
  pressed: '#e2ddcf',
  photoTint: '#dfe5dd', // behind initials
  sheen: '#fff3d1',

  onDark: '#ffffff',
  onAmber: '#16211c',
  black: '#000000', // camera view, QR modules
  white: '#ffffff', // QR quiet zone: always pure white so it scans
  focus: brand.forest,
  scrim: 'rgba(15,24,20,0.55)',

  // Old names, see above.
  good: status.success,
  goodBg: status.successBg,
  warn: status.warning,
  warnBg: status.warningBg,
  bad: status.error,
  badBg: status.errorBg,
  grey: status.neutral,
  member: status.success,
  notMember: status.warningField,
  seal: brand.jade,
  onSeal: brand.onJade,
  photoEmpty: '#dfe5dd',
  photoGhost: '#dfe5dd',
  expiredBg: '#ebe7dd',
  expiredLine: '#85867b',
  shimmer: '#fff3d1',
} as const;

const web = Platform.OS === 'web';
const stack = web ? ', system-ui, -apple-system, "Segoe UI", sans-serif' : '';
/** Bundled by expo-font (src/ui/fonts.ts). On the web the stack falls back to the system font if loading fails. */
export const font = {
  regular: `FamiljenGrotesk-Regular${stack}`,
  semi: `FamiljenGrotesk-SemiBold${stack}`,
  bold: `FamiljenGrotesk-Bold${stack}`,
} as const;

const t = (fontFamily: string, fontSize: number, lineHeight: number, extra: TextStyle = {}): TextStyle => ({
  fontFamily,
  fontSize,
  lineHeight,
  ...extra,
});

const title = t(font.bold, 28, 32, { letterSpacing: -0.3 });
const bodyStrong = t(font.semi, 16, 24);
const time = t(font.semi, 22, 28, { fontVariant: ['tabular-nums'] });

/** Seven sizes: 14, 16, 18, 22, 28, 40, 56. Spread into a StyleSheet entry: `{ ...type.body, color: color.muted }`. */
export const type = {
  small: t(font.regular, 14, 20),
  smallStrong: t(font.semi, 14, 20),
  body: t(font.regular, 16, 24),
  bodyStrong,
  lead: t(font.semi, 18, 24), // list primary text
  heading: t(font.semi, 22, 28, { letterSpacing: -0.1 }), // section headings
  time, // clocks and counts in a line
  title, // screen titles, the name and status on the card
  scan: t(font.bold, 40, 44, { letterSpacing: -0.4 }), // door results, big numbers
  display: t(font.bold, 56, 60, { letterSpacing: -0.6 }),

  // Old names, see above.
  name: title,
  clock: time,
  button: bodyStrong,
} as const;

export const space = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 40, xxxl: 64 } as const;
export const radius = { sm: 8, md: 12, lg: 20, card: 20, full: 999 } as const;
/** Every border and divider. Thicker lines are for focus only. */
export const hairline = 1;

/** The one shadow, for the card, sheets and banners. */
export const shadow: ViewStyle = Platform.select<ViewStyle>({
  web: { boxShadow: '0 1px 2px rgba(22,33,28,0.10), 0 12px 32px rgba(22,33,28,0.16)' },
  android: { elevation: 6 },
  default: { shadowColor: '#16211c', shadowOpacity: 0.18, shadowRadius: 20, shadowOffset: { width: 0, height: 10 } },
});

/** Smallest tap target, in px. */
export const touch = 48;
/** Maximum widths: forms, the card, single-column lists, and two-column pages. */
export const width = { form: 440, card: 380, list: 640, wide: 1040 } as const;
/** Windows at least this wide get the two-column layouts. */
export const breakpoint = 900;
