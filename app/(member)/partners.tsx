import { useRouter } from 'expo-router';
import { Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { groupByCategory, usePartnersState } from '@/data/partners';
import { goBack } from '@/ui/goBack';
import { EmptyState, ListRow, OfflineBanner, OfflineState, ScreenHeader, ScrollPage, SectionTitle, SkeletonRows } from '@/ui/kit';
import { color, space, touch, type } from '@/ui/theme';

/** On the web a real link does the opening. Adding onPress there would open a second tab. */
function WebsiteLink({ url, name }: { url: string; name: string }) {
  const open =
    Platform.OS === 'web'
      ? ({ href: url, hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } } as object)
      : { onPress: () => void Linking.openURL(url) };
  return (
    <Text accessibilityRole="link" accessibilityLabel={`Visit website, ${name}`} style={styles.link} {...open}>
      Visit website
    </Text>
  );
}

export default function Partners() {
  const router = useRouter();
  const { partners, loading, error, offline } = usePartnersState(false);
  const groups = groupByCategory(partners);

  return (
    <ScrollPage>
      <ScreenHeader title="Partners and discounts" sub="Show your card to get these." back={{ label: 'Back to my card', onPress: () => goBack(router, '/') }} />
      {groups.length > 0 && (error || offline) ? <OfflineBanner /> : null}
      {groups.length > 0 ? (
        groups.map((g) => (
          <View key={g.category}>
            <SectionTitle>{g.category}</SectionTitle>
            {g.partners.map((p) => (
              <ListRow key={p.id} title={p.name}>
                <Text style={styles.discount}>{p.discount}</Text>
                {p.address ? <Text style={styles.address}>{p.address}</Text> : null}
                {p.url && /^https?:\/\//i.test(p.url) ? <WebsiteLink url={p.url} name={p.name} /> : null}
              </ListRow>
            ))}
          </View>
        ))
      ) : loading ? (
        <SkeletonRows avatar={false} label="Loading partners" />
      ) : error ? (
        <EmptyState icon="offline" title="Couldn't load the partners" hint="Check your connection. They show up here once you're back online." />
      ) : offline ? (
        <OfflineState />
      ) : (
        <EmptyState icon="search" title="No partners yet" hint="Discounts show up here when the club adds them." />
      )}
    </ScrollPage>
  );
}

const styles = StyleSheet.create({
  discount: { ...type.bodyStrong, color: color.brand },
  address: { ...type.small, color: color.muted },
  link: { ...type.bodyStrong, color: color.brand, textDecorationLine: 'underline', alignSelf: 'flex-start', minHeight: touch, paddingVertical: space.md },
});
