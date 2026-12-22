import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { Icon, ListRow, ScreenHeader, ScrollPage } from '@/ui/kit';
import { color } from '@/ui/theme';

const LINKS = [
  { title: 'Manage partners', meta: 'Add, edit or hide discounts', icon: 'card', href: '/manage-partners' },
  { title: 'Import list', meta: 'Load a list of people who already paid', icon: 'upload', href: '/import' },
  { title: 'Scan card', meta: "Open a member's page from their QR code", icon: 'scan', href: '/scan-member' },
] as const;

export default function More() {
  const router = useRouter();
  return (
    <ScrollPage>
      <ScreenHeader title="More" />
      <View>
        {LINKS.map((l) => (
          <ListRow
            key={l.href}
            title={l.title}
            meta={l.meta}
            leading={<Icon name={l.icon} tint={color.brand} />}
            chevron
            accessibilityLabel={l.title}
            onPress={() => router.push(l.href)}
          />
        ))}
      </View>
    </ScrollPage>
  );
}
