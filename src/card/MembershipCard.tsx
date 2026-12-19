import { Image, Platform, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import Svg, { Circle, Path } from 'react-native-svg';
import { formatYear } from '@/domain/membershipYear';
import { color, font, radius, space, type } from '@/ui/theme';
import { LiveClock } from './LiveClock';
import { Shimmer } from './Shimmer';

export type MembershipCardProps = {
  name: string;
  photoUri: string | null;
  status: 'active' | 'pending' | 'expired';
  year: string;
  /** No approved photo yet: show "Photo pending" in place of the photo. */
  photoPending: boolean;
  qrValue: string;
  /** Server-minus-device clock offset in ms, for the live clock. */
  offsetMs: number;
};

const seal = require('../../assets/brand/seal.png');

/**
 * The card is the product. Three states that differ in shape as well as colour, so a glance across a counter
 * can't mistake one for another:
 *   active   solid forest card, mint ACTIVE band with a tick, moving shimmer
 *   pending  white card with a dashed border, amber band, no shimmer
 *   expired  grey card, dark band, photo in grey
 */
export function MembershipCard({ name, photoUri, status, year, photoPending, qrValue, offsetMs }: MembershipCardProps) {
  const active = status === 'active';
  const pending = status === 'pending';
  const ink = active ? color.onDark : color.ink;
  const quiet = active ? color.mintText : color.muted;
  return (
    <View style={[styles.card, active ? styles.cardActive : pending ? styles.cardPending : styles.cardExpired]}>
      <View style={styles.top}>
        <View style={styles.header}>
          <Image source={seal} style={styles.seal} alt="" />
          <Text style={[styles.club, { color: ink }]}>ACAC</Text>
          <Text style={[styles.year, { color: quiet }]}>{formatYear(year)}</Text>
        </View>
        <View style={styles.photoBox}>
          {photoPending ? (
            <View style={[styles.photo, styles.photoMissing]}>
              <Text style={styles.photoMissingText}>Photo pending</Text>
            </View>
          ) : photoUri ? (
            <Image source={{ uri: photoUri }} style={[styles.photo, !active && styles.grey]} accessibilityLabel="Member photo" />
          ) : (
            <View style={[styles.photo, styles.photoMissing]} />
          )}
        </View>
        <Text style={[styles.name, { color: ink }]} accessibilityRole="header" numberOfLines={2}>
          {name}
        </Text>
        {active ? (
          <View style={[styles.band, styles.bandActive]}>
            <Svg width={44} height={44} viewBox="0 0 44 44">
              <Circle cx={22} cy={22} r={20} fill={color.forest} />
              <Path d="M12.5 22.5 19.5 29.5 32 15.5" stroke={color.mint} strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </Svg>
            <Text style={styles.statusActive}>ACTIVE</Text>
          </View>
        ) : pending ? (
          <View style={[styles.band, styles.bandPending]}>
            <Svg width={36} height={36} viewBox="0 0 36 36">
              <Circle cx={18} cy={18} r={15} fill="none" stroke={color.warn} strokeWidth={3.5} />
              <Path d="M18 18V9M18 18l6 4" stroke={color.warn} strokeWidth={3.5} strokeLinecap="round" fill="none" />
            </Svg>
            <View style={styles.bandStack}>
              <Text style={styles.pending}>Pending payment</Text>
              <Text style={styles.statusPending}>Not active</Text>
            </View>
          </View>
        ) : (
          <View style={[styles.band, styles.bandExpired]}>
            <Svg width={36} height={36} viewBox="0 0 36 36">
              <Circle cx={18} cy={18} r={15} fill="none" stroke={color.onDark} strokeWidth={3.5} />
              <Path d="M8 28 28 8" stroke={color.onDark} strokeWidth={3.5} strokeLinecap="round" />
            </Svg>
            <Text style={styles.statusExpired}>Not active</Text>
          </View>
        )}
        <View style={styles.clockBox}>
          <LiveClock offsetMs={offsetMs} style={[styles.clock, { color: ink }]} />
          <Text style={[styles.clockCaption, { color: quiet }]}>Toronto time</Text>
        </View>
        {active ? <Shimmer /> : null}
      </View>
      <View style={[styles.qrStrip, pending && styles.qrPending]}>
        <QRCode value={qrValue} size={168} color={color.black} backgroundColor={color.white} quietZone={0} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { width: '100%', maxWidth: 420, alignSelf: 'center', borderRadius: radius.card, overflow: 'hidden' },
  cardActive: { backgroundColor: color.forest },
  cardPending: { backgroundColor: color.surface, borderWidth: 3, borderStyle: 'dashed', borderColor: color.forest },
  cardExpired: { backgroundColor: color.expiredBg, borderWidth: 3, borderColor: color.expiredLine },
  top: { padding: space.lg + 2, gap: space.md, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  seal: { width: 36, height: 36, borderRadius: 18 },
  club: { ...type.heading, fontSize: 24, lineHeight: 28, flex: 1, letterSpacing: 1 },
  year: { ...type.heading, fontFamily: font.semi },
  photoBox: { width: '100%' },
  photo: { width: '100%', aspectRatio: 1.15, borderRadius: radius.lg },
  grey: { opacity: 0.55, ...(Platform.OS === 'web' ? ({ filter: 'grayscale(1)' } as object) : null) },
  photoMissing: { backgroundColor: color.photoEmpty, alignItems: 'center', justifyContent: 'center' },
  photoMissingText: { ...type.heading, color: color.muted },
  name: { ...type.name },
  band: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.md, borderRadius: radius.md, paddingVertical: space.md, paddingHorizontal: space.md },
  bandActive: { backgroundColor: color.mint, minHeight: 84 },
  bandPending: { backgroundColor: color.warnBg, borderWidth: 3, borderStyle: 'dashed', borderColor: color.warn, justifyContent: 'flex-start', minHeight: 84 },
  bandExpired: { backgroundColor: color.grey, minHeight: 84 },
  bandStack: { flex: 1 },
  statusActive: { ...type.display, color: color.forest },
  pending: { fontFamily: font.bold, fontSize: 26, lineHeight: 30, color: color.warn },
  statusPending: { ...type.smallStrong, fontSize: 16, color: color.warn },
  statusExpired: { fontFamily: font.bold, fontSize: 40, lineHeight: 44, color: color.onDark },
  clockBox: { alignItems: 'flex-start', gap: 0 },
  clock: { ...type.clock },
  clockCaption: { ...type.small },
  qrPending: { borderTopWidth: 3, borderStyle: 'dashed', borderTopColor: color.forest },
  qrStrip: { backgroundColor: color.white, alignItems: 'center', paddingVertical: space.xl, paddingHorizontal: space.xl },
});
