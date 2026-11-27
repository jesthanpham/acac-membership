import { Tabs } from 'expo-router/js-tabs';
import { useEffect, useMemo, useState } from 'react';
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
  const savedCard = useMemo(() => loadSnapshot(), [session.uid, session.status]); // eslint-disable-line react-hooks/exhaustive-deps
  const gate = gateFor(session, isSigningUp(), savedCard);

  // On a cold start, mount the navigator only once we know who this is. Mounting it earlier lets a guard
  // that is still false (exec, while the profile loads) redirect away from the reloaded URL for good.
  const [started, setStarted] = useState(false);
  if (!started && session.status !== 'loading') setStarted(true);
  const showNavigator = started || gate.member; // a saved card for this user shows at once, offline too

  useEffect(registerServiceWorker, []);

  // Once mounted, the navigator stays mounted while loading so screens keep their state and errors.
  return (
    <View style={{ flex: 1 }}>
      {showNavigator ? (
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
      ) : null}
      <StatusOverlay spinner={gate.spinner} serverError={gate.serverError} />
    </View>
  );
}
