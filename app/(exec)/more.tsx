import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { useRole } from '@/auth/useRole';
import { mayDo } from '@/domain/roles';
import { Icon, ListRow, ScreenHeader, ScrollPage } from '@/ui/kit';
import { color } from '@/ui/theme';

const LINKS = [
  { title: 'Manage partners', meta: 'Add, edit or hide discounts', icon: 'card', href: '/manage-partners', job: 'editPartners' },
  { title: 'Import list', meta: 'Load a list of people who already paid', icon: 'upload', href: '/import', job: 'importList' },
] as const;

export default function More() {
  const role = useRole();
  const links = LINKS.filter((l) => mayDo(role, l.job));
  const router = useRouter();
  return (
    <ScrollPage>
      <ScreenHeader title="More" />
      <View>
        {links.map((l) => (
          <ListRow
            key={l.href}
            title={l.title}
            meta={l.meta}
            leading={<Icon name={l.icon} tint={color.muted} />}
            chevron
            accessibilityLabel={l.title}
            onPress={() => router.push(l.href)}
          />
        ))}
      </View>
    </ScrollPage>
  );
}
