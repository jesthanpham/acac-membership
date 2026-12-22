import { Platform, type TextStyle, type ViewStyle } from 'react-native';

/**
 * The one place for colour, type, spacing, radius and shadow.
 *
 * Forest and jade are the club's colours and never mean anything. Green, amber, red and plum below are
 * status colours and never decorate. The four status fields also differ in lightness, so they can be told apart
 * without seeing hue.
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
} as const;

export const color = {
  paper: '#ffffff', // app background
  surface: '#ffffff', // inputs, sheets, raised rows
  sunken: '#f1f3f1', // expired card, quiet fills, skeletons
  ink: '#16211c', // body text
  muted: '#5c635f', // secondary text
  line: '#e0e3e0', // hairlines
  lineStrong: '#868c88', // input and secondary button borders, 3:1 on paper and white

  ...brand,
  ...status,
  brand: brand.forest, // primary buttons and links
  brandHover: '#2a5f4b',
  brandPressed: brand.forestDeep,
  mint: '#cfe9d6', // the active band, on forest
  mintText: '#cfe3d8', // quiet text on forest

  disabledBg: '#e8eae8',
  disabledText: '#5c635f',
  hover: '#f1f3f1',
  pressed: '#e4e7e4',
  photoTint: '#dfe5dd', // behind initials

  onDark: '#ffffff',
  onAmber: '#16211c',
  black: '#000000', // camera view, QR modules
  white: '#ffffff', // QR quiet zone: always pure white so it scans
  focus: brand.forest,
  scrim: 'rgba(15,24,20,0.55)',
} as const;

/** The system font everywhere: San Francisco on Apple devices, Roboto on Android, Segoe UI on Windows. */
const family = Platform.OS === 'web' ? 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif' : undefined;
type Weight = '400' | '600' | '700';
const face = (fontWeight: Weight): TextStyle => (family ? { fontFamily: family, fontWeight } : { fontWeight });
/** Spread into a style: `{ ...font.semi, color: color.forest }`. */
export const font = { regular: face('400'), semi: face('600'), bold: face('700') } as const;

const t = (weight: TextStyle, fontSize: number, lineHeight: number, extra: TextStyle = {}): TextStyle => ({
  ...weight,
  fontSize,
  lineHeight,
  ...extra,
});

/** Seven sizes: 13, 15, 16, 18, 22, 32, 44. Spread into a StyleSheet entry: `{ ...type.body, color: color.muted }`. */
export const type = {
  small: t(font.regular, 13, 18),
  smallStrong: t(font.semi, 13, 18),
  body: t(font.regular, 15, 22),
  bodyStrong: t(font.semi, 15, 22),
  lead: t(font.semi, 16, 22), // list primary text
  heading: t(font.semi, 18, 24), // section headings
  time: t(font.semi, 18, 24, { fontVariant: ['tabular-nums'] }), // clocks and counts in a line
  title: t(font.bold, 22, 28, { letterSpacing: -0.2 }), // screen titles, the name and status on the card
  scan: t(font.bold, 32, 36, { letterSpacing: -0.3 }), // door results, big numbers
  display: t(font.bold, 44, 48, { letterSpacing: -0.5 }),
} as const;

export const space = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 40, xxxl: 64 } as const;
export const radius = { sm: 4, md: 6, lg: 8, full: 999 } as const;
/** Every border and divider. Thicker lines are for focus only. */
export const hairline = 1;

/** The one shadow, for the card, sheets and banners. */
export const shadow: ViewStyle = Platform.select<ViewStyle>({
  web: { boxShadow: '0 1px 2px rgba(22,33,28,0.08), 0 4px 12px rgba(22,33,28,0.08)' },
  android: { elevation: 2 },
  default: { shadowColor: '#16211c', shadowOpacity: 0.1, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
});

/** Smallest tap target, in px. */
export const touch = 44;
/** Maximum widths: forms, the card, single-column lists, and two-column pages. */
export const width = { form: 440, card: 380, list: 640, wide: 1040 } as const;
/** Windows at least this wide get the two-column layouts. */
export const breakpoint = 900;
