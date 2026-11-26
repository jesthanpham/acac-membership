import { Text, View } from 'react-native';
import { useSession } from '@/auth/useSession';

// Placeholder: Task 6 replaces this with the membership card.
export default function MemberHome() {
  const { user } = useSession();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <Text accessibilityRole="header">{user?.name ?? ''}</Text>
    </View>
  );
}
