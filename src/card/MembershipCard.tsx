import { Image, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { formatYear } from '@/domain/membershipYear';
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

export function MembershipCard({ name, photoUri, status, year, photoPending, qrValue, offsetMs }: MembershipCardProps) {
  const active = status === 'active';
  return (
    <View style={[styles.card, active ? styles.cardActive : styles.cardInactive]}>
      <View style={styles.top}>
      <View style={styles.header}>
        <Text style={styles.club}>ACAC</Text>
        <Text style={styles.year}>{formatYear(year)}</Text>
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
      <Text style={styles.name} accessibilityRole="header">
        {name}
      </Text>
      {active ? (
        <Text style={styles.statusActive}>ACTIVE</Text>
      ) : (
        <View style={styles.inactiveBlock}>
          {status === 'pending' ? <Text style={styles.pending}>Pending payment</Text> : null}
          <Text style={styles.statusInactive}>Not active</Text>
        </View>
      )}
      <LiveClock offsetMs={offsetMs} style={styles.clock} />
      {active ? <Shimmer /> : null}
      </View>
      <View style={styles.qr}>
        <QRCode value={qrValue} size={150} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { width: '100%', maxWidth: 380, alignSelf: 'center', borderRadius: 20, borderWidth: 6, padding: 20, alignItems: 'center', gap: 10, overflow: 'hidden', backgroundColor: '#fff' },
  cardActive: { borderColor: '#1b8a3a' },
  cardInactive: { borderColor: '#9e9e9e', backgroundColor: '#eee' },
  top: { width: '100%', alignItems: 'center', gap: 10, overflow: 'hidden' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', width: '100%' },
  club: { fontSize: 28, fontWeight: '800', letterSpacing: 2 },
  year: { fontSize: 28, fontWeight: '700' },
  photoBox: { marginTop: 4 },
  photo: { width: 200, height: 200, borderRadius: 16 },
  grey: { opacity: 0.5 },
  photoMissing: { backgroundColor: '#ddd', alignItems: 'center', justifyContent: 'center' },
  photoMissingText: { fontSize: 22, fontWeight: '600', color: '#555' },
  name: { fontSize: 30, fontWeight: '700', textAlign: 'center' },
  statusActive: { fontSize: 52, fontWeight: '900', color: '#1b8a3a' },
  inactiveBlock: { alignItems: 'center' },
  pending: { fontSize: 24, fontWeight: '700', color: '#b26a00' },
  statusInactive: { fontSize: 44, fontWeight: '900', color: '#666' },
  clock: { fontSize: 32, fontWeight: '600' },
  qr: { marginTop: 6, padding: 8, backgroundColor: '#fff' },
});
