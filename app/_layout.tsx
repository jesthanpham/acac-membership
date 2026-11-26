import { Tabs } from 'expo-router/js-tabs';
import { useEffect } from 'react';
import { useSession } from '@/auth/useSession';
import { claimImport } from '@/data/memberships';

export default function RootLayout() {
  const { status, user, uid } = useSession();
  const signedIn = status === 'signed-in';
  const isExec = signedIn && user?.role === 'exec';

  // Verifying email later should still activate an imported membership.
  useEffect(() => {
    if (signedIn) claimImport().catch((e) => console.warn('claimImport failed', e));
  }, [signedIn, uid]);

  if (status === 'loading') return null;

  return (
    <Tabs screenOptions={{ headerShown: false, tabBarStyle: { display: isExec ? 'flex' : 'none' } }}>
      <Tabs.Protected guard={!signedIn}>
        <Tabs.Screen name="(auth)" />
      </Tabs.Protected>
      <Tabs.Protected guard={signedIn}>
        <Tabs.Screen name="(member)" options={{ title: 'My card' }} />
      </Tabs.Protected>
      <Tabs.Protected guard={isExec}>
        <Tabs.Screen name="(exec)" options={{ title: 'Members' }} />
      </Tabs.Protected>
    </Tabs>
  );
}
