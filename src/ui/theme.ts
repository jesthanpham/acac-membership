import { Platform, type TextStyle, type ViewStyle } from 'react-native';

/**
 * The one place for colour, type, spacing, radius and photo sizes.
 *
 * Forest is the club's colour: the header band, the main button and links. Green, amber, red and plum below are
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
} as const;

export const color = {
  paper: '#ffffff', // app background
  page: '#eaefec', // behind the membership card
  surface: '#ffffff', // inputs, sheets, raised rows
  sunken: '#f1f3f1', // quiet fills
  ink: '#16211c', // body text
  muted: '#5c635f', // secondary text
  line: '#d5dcd8', // hairlines, skeletons
  lineCard: '#b9c4be', // around the card and grouped rows, above the tab bar
  lineStrong: '#868c88', // input and secondary button borders, 3:1 on paper and white

  ...brand,
  ...status,
  brand: brand.forest, // primary buttons and links
  brandHover: '#2a5f4b',
  brandPressed: brand.forestDeep,

  disabledBg: '#e8eae8',
  disabledText: '#5c635f',
  hover: '#f1f3f1',
  pressed: '#e4e7e4',
  photo: '#d9dddb', // behind a photo, and the tile when there is none
  photoFigure: '#a3aaa6', // the head and shoulders on that tile

  onDark: '#ffffff',
  onAmber: '#16211c',
  black: '#000000', // camera view, QR modules
  white: '#ffffff', // QR quiet zone: always pure white so it scans
  focus: brand.forest,
  scrim: 'rgba(15,24,20,0.55)',
} as const;

/** The system font everywhere: San Francisco on Apple devices, Roboto on Android, Segoe UI on Windows. */
const family = Platform.OS === 'web' ? 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif' : undefined;
type Weight = '400' | '500' | '600' | '700';
const face = (fontWeight: Weight): TextStyle => (family ? { fontFamily: family, fontWeight } : { fontWeight });
/** Spread into a style: `{ ...font.semi, color: color.forest }`. */
export const font = { regular: face('400'), medium: face('500'), semi: face('600'), bold: face('700') } as const;

const t = (weight: TextStyle, fontSize: number, lineHeight: number, extra: TextStyle = {}): TextStyle => ({
  ...weight,
  fontSize,
  lineHeight,
  ...extra,
});

/** Spread into a StyleSheet entry: `{ ...type.body, color: color.muted }`. */
export const type = {
  tiny: t(font.regular, 12, 16), // tab labels, photo captions
  tinyStrong: t(font.bold, 12, 16), // the open tab
  fact: t(font.regular, 12, 20), // names of the facts on the card, on the same line height as their values
  small: t(font.regular, 13, 18),
  smallStrong: t(font.semi, 13, 18),
  tab: t(font.regular, 14, 20), // filters and text links in a tool row
  tabStrong: t(font.semi, 14, 20),
  status: t(font.medium, 14, 20), // icon and word in a list
  body: t(font.regular, 15, 20),
  bodyMedium: t(font.medium, 15, 20), // values on the card
  bodyStrong: t(font.semi, 15, 20), // list primary text, buttons
  lead: t(font.semi, 16, 22),
  club: t(font.bold, 16, 20), // "ACAC" in the forest band
  heading: t(font.semi, 18, 24), // section headings
  nameLong: t(font.bold, 17, 20), // a name that needs three lines on the card
  name: t(font.bold, 20, 24, { letterSpacing: -0.2 }), // the name and status on the card
  title: t(font.bold, 22, 28, { letterSpacing: -0.2 }), // screen titles
  door: t(font.regular, 17, 24), // quiet lines on a door result
  doorStrong: t(font.semi, 17, 24),
  doorName: t(font.bold, 26, 32, { letterSpacing: -0.2 }),
  doorLong: t(font.bold, 28, 34, { letterSpacing: -0.3 }), // a door result that takes a sentence
  doorWord: t(font.bold, 36, 42, { letterSpacing: -0.6 }), // "Member price"
} as const;

/** `snug` and `card` are for inside the card and rows. */
export const space = { xxs: 2, xs: 4, sm: 8, snug: 10, md: 12, card: 14, lg: 16, xl: 24, xxl: 40, xxxl: 64 } as const;
export const radius = { photo: 3, sm: 4, md: 6, lg: 8 } as const;
/** Every border and divider. Thicker lines are for focus, the open tab and the photo at the door only. */
export const hairline = 1;
export const thick = 3;

/** Photos are portrait, like on an ID card. `ratio` is width over height. */
export const photo = { ratio: 116 / 148, card: { width: 116, height: 148 }, row: { width: 42, height: 54 }, doorHeight: 260, doorMinHeight: 96 } as const;

/** Smallest tap target, in px. */
export const touch = 44;
/** Maximum widths: forms, the card, single-column lists, and two-column pages. */
export const width = { form: 440, card: 380, list: 640, wide: 1040 } as const;
/** Windows at least this wide get the two-column layouts. */
export const breakpoint = 900;
