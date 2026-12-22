import { useState } from 'react';
import { Image, Platform, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { formatYear } from '@/domain/membershipYear';
import { Icon, type IconName } from '@/ui/Icon';
import { initials } from '@/ui/initials';
import { color, hairline, radius, shadow, space, type, width } from '@/ui/theme';
import { LiveClock } from './LiveClock';
import { Shimmer, useSheen } from './Shimmer';

/**
 * - active: paid, photo approved
 * - active-unverified: paid, but nobody has approved a photo, so the card alone does not prove who this is
 * - pending: never paid
 * - expired: paid for an earlier year
 * - stale: saved on this phone too long ago to trust
 */
export type CardState = 'active' | 'active-unverified' | 'pending' | 'expired' | 'stale';

export type MembershipCardProps = {
  name: string;
  photoUri: string | null;
  status: CardState;
  year: string;
  /** No approved photo yet. An "active" card then shows as "active-unverified". */
  photoPending: boolean;
  /** There is an approved photo, but it could not be downloaded. */
  photoFailed?: boolean;
  qrValue: string;
  /** Server-minus-device clock offset in ms, for the live clock. */
  offsetMs: number;
  /** Set when the card comes from the offline copy: when that copy was last confirmed. Adds a line saying so. */
  offlineSince?: Date | null;
  /** The card is a saved copy and the server is being asked right now. Wins over `offlineSince`. */
  checking?: boolean;
};

type Look = {
  word: string;
  /** Second line in the status block, for every state a cashier should turn away. */
  sub?: string;
  note?: string;
  icon: IconName;
  card: ViewStyle;
  block: ViewStyle;
  tint: string;
};

/**
 * What each state looks like. They differ in ground, block and icon as well as colour, so a glance across a
 * counter can't mistake one for another:
 *   active             club artwork in forest, brass edge, moving sheen, mint block
 *   active-unverified  white card, solid amber block
 *   pending            white card, outlined block
 *   expired            grey card, solid dark block, photo in grey
 *   stale              grey card, outlined block, photo in grey
 */
const outlined: ViewStyle = { backgroundColor: color.surface, borderColor: color.ink };
const LOOKS: Record<CardState, Look> = {
  active: {
    word: 'Active',
    icon: 'check',
    card: { backgroundColor: color.forest, borderColor: 'transparent' },
    block: { backgroundColor: color.mint, borderColor: color.mint },
    tint: color.forestDeep,
  },
  'active-unverified': {
    word: 'Paid',
    note: 'Photo not approved yet. Show photo ID.',
    icon: 'warning',
    card: { backgroundColor: color.surface, borderColor: color.warningField },
    block: { backgroundColor: color.warningField, borderColor: color.warningField },
    tint: color.onAmber,
  },
  pending: {
    word: 'Not paid yet',
    sub: 'Not active',
    note: 'Show this to an exec to pay.',
    icon: 'clock',
    card: { backgroundColor: color.surface, borderColor: color.lineStrong },
    block: outlined,
    tint: color.ink,
  },
  expired: {
    word: 'Expired',
    sub: 'Not active',
    note: 'Show this to an exec to renew.',
    icon: 'ban',
    card: { backgroundColor: color.sunken, borderColor: color.lineStrong },
    block: { backgroundColor: color.neutral, borderColor: color.neutral },
    tint: color.onDark,
  },
  stale: {
    word: 'Out of date',
    sub: "Can't confirm",
    note: 'Go online to refresh your card',
    icon: 'offline',
    card: { backgroundColor: color.sunken, borderColor: color.lineStrong },
    block: outlined,
    tint: color.ink,
  },
};

const sealMark = require('../../assets/brand/seal-mark.png');
const ground = require('../../assets/brand/card-ground.jpg');

const checkedAt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Toronto',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Steps the name down so it fits beside the photo without making the card taller. Three lines is the most. */
const nameStyle = (name: string) => {
  const longestWord = Math.max(...name.split(/\s+/).map((w) => w.length));
  if (name.length > 34 || longestWord > 16) return styles.nameLongest;
  return name.length > 24 || longestWord > 12 ? styles.nameLong : styles.name;
};

/** The card is the product. At 375px wide every state is at most 560px tall, QR included. */
export function MembershipCard({ name, photoUri, status, year, photoPending, qrValue, offsetMs, photoFailed = false, offlineSince, checking = false }: MembershipCardProps) {
  const state: CardState = status === 'active' && photoPending ? 'active-unverified' : status;
  const look = LOOKS[state];
  const active = state === 'active';
  const ink = active ? color.onDark : color.ink;
  const quiet = active ? color.mintText : color.muted;
  const sheen = useSheen(active);
  const freshness = checking ? 'Checking…' : offlineSince ? `Offline. Last checked ${checkedAt.format(offlineSince)}` : null;
  return (
    <View style={[styles.card, look.card]}>
      {active ? (
        <View aria-hidden pointerEvents="none" style={styles.brass}>
          {sheen ? <Shimmer progress={sheen} tint={color.sheen} strength={0.95} /> : null}
          <View style={styles.ground}>
            <Image source={ground} style={styles.art} resizeMode="cover" alt="" />
            {sheen ? <Shimmer testID="shimmer" progress={sheen} tint={color.mint} strength={0.14} /> : null}
            <View style={styles.edge} />
          </View>
        </View>
      ) : null}

      <View style={styles.header}>
        <Image source={sealMark} style={styles.seal} alt="" />
        <View style={styles.fill}>
          <Text style={[styles.club, { color: ink }]}>ACAC</Text>
          <Text numberOfLines={1} style={[styles.small, { color: quiet }]}>
            Asian Canadians Association Carleton
          </Text>
        </View>
      </View>

      <View style={styles.identity}>
        <Photo key={photoUri} name={name} uri={photoPending ? null : photoUri} missing={photoPending} unloaded={photoFailed} grey={state !== 'active' && state !== 'active-unverified'} />
        <View style={styles.details}>
          <View>
            <Text accessibilityRole="header" numberOfLines={3} style={[nameStyle(name), { color: ink }]}>
              {name}
            </Text>
            <Text style={[styles.small, { color: quiet }]}>{formatYear(year)}</Text>
          </View>
          <View role="status" accessibilityLabel={`Membership status: ${look.word}`} style={[styles.block, look.block]}>
            <Icon name={look.icon} size={28} tint={look.tint} weight={active ? 3 : 2.25} />
            <View style={styles.fill}>
              <Text style={[look.word.length > 8 ? styles.wordLong : styles.word, { color: look.tint }]}>{look.word}</Text>
              {look.sub ? <Text style={[styles.sub, { color: look.tint }]}>{look.sub}</Text> : null}
            </View>
          </View>
        </View>
      </View>

      {look.note || freshness ? (
        <View style={styles.notes}>
          {look.note ? <Text style={[styles.note, { color: ink }]}>{look.note}</Text> : null}
          {freshness ? <Text style={[styles.small, { color: quiet }]}>{freshness}</Text> : null}
        </View>
      ) : null}

      <View style={styles.clockRow}>
        <LiveClock offsetMs={offsetMs} style={[styles.clock, { color: ink }]} />
        <Text style={[styles.small, { color: quiet }]}>Ottawa time</Text>
      </View>

      <View accessible accessibilityRole="image" accessibilityLabel={`Membership QR code for ${name}`} style={[styles.qr, !active && styles.qrOnLight]}>
        <QRCode value={qrValue} size={QR} color={color.black} backgroundColor={color.white} quietZone={0} />
      </View>
    </View>
  );
}

/** The approved photo, or initials when there is none or it can't be shown. Keyed by its address by the caller. */
function Photo({ name, uri, missing, unloaded, grey }: { name: string; uri: string | null; missing: boolean; unloaded: boolean; grey: boolean }) {
  const [failed, setFailed] = useState(false);
  if (uri && !failed) {
    return <Image source={{ uri }} style={[styles.photo, grey && styles.grey]} resizeMode="cover" accessibilityLabel="Member photo" onError={() => setFailed(true)} />;
  }
  const caption = missing ? 'No approved photo' : failed || unloaded ? "Photo didn't load" : null;
  return (
    <View style={[styles.photo, styles.photoEmpty]}>
      <Text aria-hidden style={styles.initials}>
        {initials(name)}
      </Text>
      {caption ? <Text style={styles.photoCaption}>{caption}</Text> : null}
    </View>
  );
}

const QR = 160;
const QR_TILE = 200; // 20px of white on every side, so it scans on the dark card
const PHOTO = { width: 114, height: 152 };
const inner = radius.lg - hairline;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  card: { ...shadow, width: '100%', maxWidth: width.card, alignSelf: 'center', borderRadius: radius.lg, borderWidth: hairline, padding: space.lg, gap: space.md },

  // The brass shows as a 1px frame around the ground. The frame sits over the card's own transparent border.
  brass: { position: 'absolute', top: -hairline, right: -hairline, bottom: -hairline, left: -hairline, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: color.brass },
  ground: { position: 'absolute', top: hairline, right: hairline, bottom: hairline, left: hairline, borderRadius: inner, overflow: 'hidden', backgroundColor: color.forest },
  art: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  edge: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderRadius: inner, borderWidth: hairline, borderColor: 'rgba(255,255,255,0.14)' },

  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  seal: { width: 40, height: 40 },
  club: { ...type.lead },
  small: { ...type.small },

  identity: { flexDirection: 'row', gap: space.md },
  photo: { ...PHOTO, borderRadius: radius.md },
  photoEmpty: { backgroundColor: color.photoTint, alignItems: 'center', justifyContent: 'center', gap: space.xs, padding: space.sm },
  grey: { opacity: 0.6, ...(Platform.OS === 'web' ? ({ filter: 'grayscale(1)' } as object) : null) },
  initials: { ...type.scan, color: color.forest },
  photoCaption: { ...type.small, color: color.ink, textAlign: 'center' },
  details: { flex: 1, justifyContent: 'space-between', gap: space.sm },
  name: { ...type.title },
  nameLong: { ...type.heading },
  nameLongest: { ...type.lead },
  block: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 52, borderRadius: radius.sm, borderWidth: hairline, paddingHorizontal: space.md, paddingVertical: space.xxs },
  word: { ...type.title },
  wordLong: { ...type.lead },
  sub: { ...type.small },

  notes: { gap: space.xs },
  note: { ...type.bodyStrong },
  clockRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm },
  clock: { ...type.time },
  qr: { width: QR_TILE, height: QR_TILE, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: color.white },
  qrOnLight: { borderWidth: hairline, borderColor: color.line },
});
