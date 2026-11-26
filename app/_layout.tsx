import { Tabs } from 'expo-router/js-tabs';
import { useEffect } from 'react';
import { View } from 'react-native';
import { gateFor } from '@/auth/gate';
import { isSigningUp } from '@/auth/signingUp';
import { StatusOverlay } from '@/auth/StatusOverlay';
import { useSession } from '@/auth/useSession';
import { claimImport } from '@/data/memberships';

export default function RootLayout() {
  const session = useSession();
  const gate = gateFor(session, isSigningUp());
  const signedIn = session.status === 'signed-in';

  // Verifying email later should still activate an imported membership.
  useEffect(() => {
    if (signedIn) claimImport().catch((e) => console.warn('claimImport failed', e));
  }, [signedIn, session.uid]);

  // The navigator stays mounted while loading so screens keep their state and errors.
  return (
    <View style={{ flex: 1 }}>
      <Tabs screenOptions={{ headerShown: false, tabBarStyle: { display: gate.exec ? 'flex' : 'none' } }}>
        <Tabs.Protected guard={gate.auth}>
          <Tabs.Screen name="(auth)" />
        </Tabs.Protected>
        <Tabs.Protected guard={gate.setup}>
          <Tabs.Screen name="(setup)" />
        </Tabs.Protected>
        <Tabs.Protected guard={gate.member}>
          <Tabs.Screen name="(member)" options={{ title: 'My card' }} />
        </Tabs.Protected>
        <Tabs.Protected guard={gate.exec}>
          <Tabs.Screen name="(exec)" options={{ title: 'Members' }} />
        </Tabs.Protected>
      </Tabs>
      <StatusOverlay spinner={gate.spinner} serverError={gate.serverError} />
    </View>
  );
}
