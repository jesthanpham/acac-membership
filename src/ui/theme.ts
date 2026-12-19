import { Platform, type TextStyle } from 'react-native';

/**
 * The one place for colour, type, spacing and radius. Colours come from the club's seal: the jade of the
 * roundel (`seal`) and the dark leaf green of the artwork behind it (`forest`).
 * Every text pair below is at least 4.5:1 (7:1 for body text on `paper`).
 */
export const color = {
  paper: '#f2f6f2', // app background
  surface: '#ffffff', // inputs, QR panel, raised rows
  ink: '#17261f', // body text
  muted: '#4b5d53', // secondary text (6.4:1 on paper)
  line: '#cfdcd3', // dividers
  lineStrong: '#8fa598', // input borders (3:1 on paper)

  onSeal: '#17261f', // text on the jade (5.4:1)
  seal: '#67a386', // the roundel's jade; decoration and the brand panel only, never text
  forest: '#1f4a3a', // card ground, brand panel text-on-light
  brand: '#2b6650', // primary buttons and links (white on it 6.7:1)
  brandPressed: '#1f4a3a',
  mint: '#b9ecd0', // ACTIVE band (forest on it 7.6:1)
  mintText: '#a9d9bf', // light text on forest

  good: '#1b6b3a',
  goodBg: '#dff1e6',
  warn: '#7a4300',
  warnBg: '#fbe7bd',
  bad: '#8a2f1c',
  badBg: '#f9dfd8',
  grey: '#3b4540',

  // Door scanner. Large panels, so these are strong fields with black or white text at 7:1 or better.
  member: '#1b6b3a',
  notMember: '#f5a623',
  duplicate: '#8a2f1c',
  onDark: '#ffffff',
  onAmber: '#17261f',

  black: '#000000', // camera view, QR modules
  white: '#ffffff', // QR quiet zone: always pure white so it scans
  hover: '#e4ece6',
  photoEmpty: '#d4ddd7',
  photoGhost: 'rgba(255,255,255,0.55)',
  expiredBg: '#dde3df',
  expiredLine: '#9aa6a0',

  focus: '#17261f',
  scrim: 'rgba(0,0,0,0.55)',
  shimmer: 'rgba(255,255,255,0.32)',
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

/** Type scale. Spread into a StyleSheet entry: `{ ...type.body, color: color.muted }`. */
export const type = {
  display: t(font.bold, 56, 58, { letterSpacing: -0.5 }), // ACTIVE
  title: t(font.bold, 30, 34, { letterSpacing: -0.2 }), // screen titles
  name: t(font.bold, 34, 36, { letterSpacing: -0.3 }), // the member's name on the card
  heading: t(font.bold, 20, 26), // section headings
  lead: t(font.semi, 18, 24), // list primary text
  body: t(font.regular, 16, 23),
  bodyStrong: t(font.semi, 16, 23),
  small: t(font.regular, 14, 20),
  smallStrong: t(font.semi, 14, 20),
  button: t(font.bold, 17, 22),
  clock: t(font.bold, 44, 46, { fontVariant: ['tabular-nums'], letterSpacing: 0.5 }),
  scan: t(font.bold, 40, 44),
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 40 } as const;
export const radius = { sm: 6, md: 10, lg: 16, card: 22 } as const;

/** Smallest tap target, in px. */
export const touch = 48;
/** Widths: forms and the card column, lists, and the point where screens go two-column. */
export const width = { form: 440, card: 380, list: 760, wide: 900 } as const;
