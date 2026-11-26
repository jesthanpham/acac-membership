import { Tabs } from 'expo-router/js-tabs';
import { useEffect, useMemo } from 'react';
import { View } from 'react-native';
import { gateFor } from '@/auth/gate';
import { isSigningUp } from '@/auth/signingUp';
import { StatusOverlay } from '@/auth/StatusOverlay';
import { SessionProvider, useSession } from '@/auth/useSession';
import { loadSnapshot } from '@/card/cardSnapshot';
import { startCapturingInstallPrompt } from '@/pwa/installPrompt';
import { registerServiceWorker } from '@/pwa/registerServiceWorker';

// Catch the browser's install prompt even if it fires before the card screen mounts.
startCapturingInstallPrompt();

export default function RootLayout() {
  return (
    <SessionProvider>
      <RootNavigator />
    </SessionProvider>
  );
}

function RootNavigator() {
  const session = useSession();
  // Re-read when the session changes: sign-out clears the snapshot, a live card saves a new one.
  const savedCardQr = useMemo(() => loadSnapshot()?.qrValue ?? null, [session.uid, session.status]); // eslint-disable-line react-hooks/exhaustive-deps
  const gate = gateFor(session, isSigningUp(), savedCardQr);

  useEffect(registerServiceWorker, []);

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
