import { Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { groupByCategory, usePartnersState } from '@/data/partners';
import { EmptyNote, ScrollPage, ScreenHeader, SectionTitle, TextLink } from '@/ui/kit';
import { color, space, type } from '@/ui/theme';

export default function Partners() {
  const { partners, loading, error } = usePartnersState(false);
  const groups = groupByCategory(partners);

  return (
    <ScrollPage max={680} gap={space.xs}>
      <ScreenHeader title="Partners & discounts" />
      {error ? <EmptyNote>Could not load partners. Check your connection.</EmptyNote> : null}
      {!loading && !error && groups.length === 0 ? <EmptyNote>No partners yet.</EmptyNote> : null}
      {groups.map((g) => (
        <View key={g.category} style={styles.group}>
          <SectionTitle>{g.category}</SectionTitle>
          {g.partners.map((p) => (
            <View key={p.id} style={styles.item}>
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
      <View style={styles.back}>
        <TextLink href="/">Back to my card</TextLink>
      </View>
    </ScrollPage>
  );
}

const styles = StyleSheet.create({
  group: { gap: 0 },
  item: { paddingVertical: space.md, gap: 2, borderBottomWidth: StyleSheet.hairlineWidth * 2, borderColor: color.line },
  name: { ...type.lead, color: color.ink },
  discount: { ...type.heading, color: color.good },
  address: { ...type.small, color: color.muted },
  link: { ...type.bodyStrong, color: color.brand, textDecorationLine: 'underline', paddingVertical: space.sm, alignSelf: 'flex-start' },
  back: { marginTop: space.lg },
});
