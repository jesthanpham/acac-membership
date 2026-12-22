import { useRouter, type Href } from 'expo-router';
import { View } from 'react-native';
import { ListRow, ScreenHeader, ScrollPage } from '@/ui/kit';

const LINKS = [
  { title: 'Manage partners', meta: 'Add, edit or hide discounts', href: '/manage-partners' },
  { title: 'Import list', meta: 'Load a list of people who already paid', href: '/import' },
  { title: 'Scan card', meta: "Open a member's page from their QR code", href: '/scan-member' },
];

export default function More() {
  const router = useRouter();
  return (
    <ScrollPage max={640}>
      <ScreenHeader title="More" />
      <View>
        {LINKS.map((l) => (
          <ListRow key={l.href} title={l.title} meta={l.meta} accessibilityLabel={l.title} onPress={() => router.push(l.href as Href)} />
        ))}
      </View>
    </ScrollPage>
  );
}
