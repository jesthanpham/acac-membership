import { Text, View } from 'react-native';
import { signOutNow, useSession } from '@/auth/useSession';
import { Button } from '@/ui/form';

// Placeholder: Task 6 replaces this with the membership card (and keeps Sign out).
export default function MemberHome() {
  const { user } = useSession();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 }}>
      <Text accessibilityRole="header">{user?.name ?? ''}</Text>
      <Button secondary label="Sign out" onPress={() => void signOutNow()} />
    </View>
  );
}
