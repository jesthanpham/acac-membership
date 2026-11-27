import { Link } from 'expo-router';
import { Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { groupByCategory, usePartnersState } from '@/data/partners';

export default function Partners() {
  const { partners, loading, error } = usePartnersState(false);
  const groups = groupByCategory(partners);

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Text style={styles.heading} accessibilityRole="header">Partners & discounts</Text>
      {error ? <Text style={styles.empty}>Could not load partners. Check your connection.</Text> : null}
      {!loading && !error && groups.length === 0 ? <Text style={styles.empty}>No partners yet.</Text> : null}
      {groups.map((g) => (
        <View key={g.category} style={styles.group}>
          <Text style={styles.category} accessibilityRole="header">{g.category}</Text>
          {g.partners.map((p) => (
            <View key={p.id} style={styles.card}>
              <Text style={styles.name}>{p.name}</Text>
              <Text style={styles.discount}>{p.discount}</Text>
              {p.address ? <Text style={styles.address}>{p.address}</Text> : null}
              {p.url && /^https?:\/\//i.test(p.url) ? (
                <Text
                  style={styles.link}
                  accessibilityRole="link"
                  {...(Platform.OS === 'web' ? ({ href: p.url, target: '_blank', rel: 'noopener noreferrer' } as object) : {})}
                  onPress={() => void Linking.openURL(p.url as string)}
                >
                  Visit website
                </Text>
              ) : null}
            </View>
          ))}
        </View>
      ))}
      {/* Members have no tab bar, so this is their only way back in the home-screen app. */}
      <Link href="/" style={styles.back}>
        Back to my card
      </Link>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 16, gap: 8, maxWidth: 520, width: '100%', alignSelf: 'center' },
  heading: { fontSize: 28, fontWeight: '700' },
  empty: { color: '#666', fontSize: 16, paddingVertical: 12 },
  category: { fontSize: 20, fontWeight: '700', marginTop: 16 },
  group: { gap: 0 },
  card: { paddingVertical: 10, gap: 2, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#bbb' },
  name: { fontSize: 18, fontWeight: '600' },
  discount: { fontSize: 20, fontWeight: '700', color: '#1b5e20' },
  address: { fontSize: 14, color: '#555' },
  link: { color: '#0b57d0', fontSize: 16 },
  back: { color: '#0b57d0', fontSize: 16, paddingVertical: 12, alignSelf: 'center' },
});
