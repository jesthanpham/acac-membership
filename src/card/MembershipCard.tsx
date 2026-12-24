import { useState } from 'react';
import { Image, Platform, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { formatMemberNo } from '@/domain/memberNo';
import { formatValidUntil, formatYear } from '@/domain/membershipYear';
import { BrandBand } from '@/ui/BrandBand';
import { Icon, type IconName } from '@/ui/Icon';
import { NoPhoto } from '@/ui/NoPhoto';
import { color, hairline, photo, radius, space, type, width } from '@/ui/theme';
import { LiveClock } from './LiveClock';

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
  /** Null until their first payment. */
  memberNo: number | null;
  photoUri: string | null;
  status: CardState;
  /** The year they paid for; for a card that was never paid, the year they would pay for. */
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
  icon: IconName;
  bar: ViewStyle;
  tint: string;
  /** What to do about it, under the QR code in place of "Scan at the door". */
  note?: string;
  /** Said instead of a last day, when a date would read as a promise. */
  validUntil?: string;
};

/**
 * What each state looks like. The bars differ in icon and lightness as well as colour, so a glance across a counter
 * can't mistake one for another:
 *   active                      solid green
 *   active-unverified, pending  pale amber
 *   expired                     solid dark grey, photo in grey
 *   stale                       white between two dark lines, photo in grey
 */
const amber: ViewStyle = { backgroundColor: color.warningBg, borderColor: color.warningBg };
const LOOKS: Record<CardState, Look> = {
  active: { word: 'Active', icon: 'check-circle', bar: { backgroundColor: color.success, borderColor: color.success }, tint: color.onDark },
  'active-unverified': { word: 'Paid', icon: 'alert-circle', bar: amber, tint: color.warning, note: 'Photo not approved yet. Show photo ID.' },
  pending: { word: 'Not paid yet', icon: 'alert-circle', bar: amber, tint: color.warning, note: 'Show this to an exec to pay.', validUntil: 'Starts when paid' },
  expired: { word: 'Expired', icon: 'ban', bar: { backgroundColor: color.neutral, borderColor: color.neutral }, tint: color.onDark, note: 'Show this to an exec to renew.' },
  stale: { word: 'Out of date', icon: 'offline', bar: { backgroundColor: color.surface, borderColor: color.ink }, tint: color.ink, note: 'Go online to refresh your card', validUntil: "Can't confirm" },
};

const checkedAt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Toronto',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** About how many average letters of the large name fit on one line beside the photo, on a 375px phone. */
const NAME_LINE = 16;
/** Chinese, Japanese and Korean characters are about twice as wide as a letter. */
const letters = (word: string) => Array.from(word).reduce((n, c) => n + (c > '\u2e7f' ? 2 : 1), 0);

/** Whether the name needs more than the two lines there are at the large size. */
export function isLongName(name: string): boolean {
  let lines = 1;
  let used = 0;
  for (const n of name.trim().split(/\s+/).map(letters)) {
    if (used && used + 1 + n > NAME_LINE) {
      lines += 1;
      used = 0;
    }
    used += (used ? 1 : 0) + n;
    while (used > NAME_LINE) {
      lines += 1;
      used -= NAME_LINE;
    }
  }
  return lines > 2;
}

/** The card is the product. At 375px wide every state is at most 560px tall, QR included. */
export function MembershipCard({ name, memberNo, photoUri, status, year, photoPending, qrValue, offsetMs, photoFailed = false, offlineSince, checking = false }: MembershipCardProps) {
  const state: CardState = status === 'active' && photoPending ? 'active-unverified' : status;
  const look = LOOKS[state];
  const long = isLongName(name);
  const freshness = checking ? 'Checking…' : offlineSince ? `Offline. Last checked ${checkedAt.format(offlineSince)}` : null;
  return (
    <View style={styles.card}>
      <BrandBand />

      <View style={styles.identity}>
        <Photo key={photoUri} uri={photoPending ? null : photoUri} missing={photoPending} unloaded={photoFailed} grey={state !== 'active' && state !== 'active-unverified'} />
        <View style={styles.who}>
          <Text accessibilityRole="header" numberOfLines={long ? 4 : 3} style={long ? styles.nameLong : styles.name}>
            {name}
          </Text>
          <View style={long ? styles.factsTight : styles.facts}>
            <Fact label="Member no." value={formatMemberNo(memberNo) ?? 'None yet'} />
            <Fact label="Membership year" value={formatYear(year)} />
            <Fact label="Valid until" value={look.validUntil ?? formatValidUntil(year)} />
          </View>
        </View>
      </View>

      <View style={[styles.bar, look.bar]}>
        {/* The clock is outside the status, or a screen reader would read the status again every second. */}
        <View role="status" accessibilityLabel={`Membership status: ${look.word}`} style={styles.status}>
          <Icon name={look.icon} size={22} tint={look.tint} />
          <Text style={[styles.word, { color: look.tint }]}>{look.word}</Text>
        </View>
        <View style={styles.time}>
          <LiveClock offsetMs={offsetMs} style={[styles.clock, { color: look.tint }]} />
          <Text style={[styles.zone, { color: look.tint }]}>Ottawa time</Text>
        </View>
      </View>

      <View style={styles.scan}>
        <View accessible accessibilityRole="image" accessibilityLabel={`Membership QR code for ${name}`} style={styles.qr}>
          <QRCode value={qrValue} size={QR} color={color.black} backgroundColor={color.white} quietZone={0} />
        </View>
        <Text style={look.note ? styles.note : styles.quiet}>{look.note ?? 'Scan at the door'}</Text>
        {freshness ? <Text style={styles.quiet}>{freshness}</Text> : null}
      </View>
    </View>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.fact}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={styles.factValue}>{value}</Text>
    </View>
  );
}

/** The approved photo, or the grey head and shoulders when there is none or it can't be shown. Keyed by its address by the caller. */
function Photo({ uri, missing, unloaded, grey }: { uri: string | null; missing: boolean; unloaded: boolean; grey: boolean }) {
  const [failed, setFailed] = useState(false);
  return (
    <View style={styles.photo}>
      {uri && !failed ? (
        <Image source={{ uri }} style={[styles.picture, grey && styles.grey]} resizeMode="cover" accessibilityLabel="Member photo" onError={() => setFailed(true)} />
      ) : (
        <NoPhoto caption={missing ? 'No approved photo' : failed || unloaded ? "Photo didn't load" : null} />
      )}
    </View>
  );
}

const QR = 160;
/** White on every side of the QR code, so any scanner finds it. */
const QR_CLEAR = 22;

const styles = StyleSheet.create({
  card: { width: '100%', maxWidth: width.card, alignSelf: 'center', backgroundColor: color.surface, borderRadius: radius.lg, borderWidth: hairline, borderColor: color.lineCard, overflow: 'hidden' },

  identity: { flexDirection: 'row', gap: space.snug, paddingHorizontal: space.card, paddingVertical: space.md },
  photo: { ...photo.card, borderRadius: radius.photo, overflow: 'hidden', backgroundColor: color.photo },
  picture: { ...photo.card },
  grey: { opacity: 0.6, ...(Platform.OS === 'web' ? ({ filter: 'grayscale(1)' } as object) : null) },

  who: { flex: 1, justifyContent: 'space-between', gap: space.sm },
  name: { ...type.name, color: color.ink },
  nameLong: { ...type.nameLong, color: color.ink },
  facts: { rowGap: space.snug },
  factsTight: { rowGap: space.xs },
  // Wraps only on a phone too narrow for both, where the value drops under its name.
  fact: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: space.xs },
  factLabel: { ...type.fact, color: color.muted },
  factValue: { ...type.bodyMedium, color: color.ink, fontVariant: ['tabular-nums'] },

  bar: { minHeight: 48, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignContent: 'center', justifyContent: 'space-between', columnGap: space.sm, paddingHorizontal: space.card, borderTopWidth: hairline, borderBottomWidth: hairline },
  status: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  word: { ...type.name },
  time: { flexDirection: 'row', alignItems: 'baseline', gap: space.xs },
  clock: { ...type.bodyStrong },
  zone: { ...type.small },

  scan: { alignItems: 'center', paddingBottom: space.snug },
  qr: { padding: QR_CLEAR, backgroundColor: color.white },
  note: { ...type.bodyStrong, color: color.ink, textAlign: 'center', paddingHorizontal: space.card },
  quiet: { ...type.small, color: color.muted, textAlign: 'center' },
});
