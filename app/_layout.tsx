import { Tabs } from 'expo-router/js-tabs';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { gateFor } from '@/auth/gate';
import { isSigningUp } from '@/auth/signingUp';
import { StatusOverlay } from '@/auth/StatusOverlay';
import { SessionProvider, useSession } from '@/auth/useSession';
import { loadSnapshot } from '@/card/cardSnapshot';
import { useServerClock } from '@/card/useServerClock';
import { NavBar } from '@/nav/NavBar';
import { installChunkRecovery } from '@/pwa/chunkRecovery';
import { startCapturingInstallPrompt } from '@/pwa/installPrompt';
import { registerServiceWorker } from '@/pwa/registerServiceWorker';
import { sendReport } from '@/report/sendReport';
import { startReporting } from '@/report/startReporting';
import { useBrandFonts } from '@/ui/fonts';
import { useWide } from '@/ui/kit';
import { color } from '@/ui/theme';
import { installWebGlobals } from '@/ui/webGlobals';

// Catch the browser's install prompt even if it fires before the card screen mounts.
startReporting(sendReport);
startCapturingInstallPrompt();
installWebGlobals();
installChunkRecovery();

export { CrashScreen as ErrorBoundary } from '@/nav/CrashScreen';

export default function RootLayout() {
  return (
    <SessionProvider>
      <RootNavigator />
    </SessionProvider>
  );
}

function RootNavigator() {
  const session = useSession();
  const wide = useWide();
  useServerClock(); // so serverDate() is right on every screen, not only the card
  useBrandFonts(); // never blocks: text uses the system font until the bundled one is ready
  // Re-read when the session changes: sign-out clears the snapshot, a live card saves a new one.
  const savedCard = useMemo(() => loadSnapshot(), [session.uid, session.status]); // eslint-disable-line react-hooks/exhaustive-deps
  const now = gateFor(session, isSigningUp(), savedCard);
  // The profile listener can drop out for a moment. Keep the screens under the overlay, with whatever was typed there.
  const [lastSession, setLastSession] = useState(session);
  const changed = session.status !== lastSession.status || session.uid !== lastSession.uid || session.user?.role !== lastSession.user?.role;
  if (session.status !== 'error' && changed) setLastSession(session);
  const last = gateFor(lastSession, false, savedCard);
  const hold = now.serverError && lastSession.uid === session.uid && !last.auth;
  const gate = hold ? { ...last, spinner: now.spinner, serverError: now.serverError } : now;

  // On a cold start, mount the navigator only once we know who this is. Mounting it earlier lets a guard
  // that is still false (exec, while the profile loads) redirect away from the reloaded URL for good.
  const [started, setStarted] = useState(false);
  if (!started && session.status !== 'loading') setStarted(true);
  const showNavigator = started || gate.member; // a saved card for this user shows at once, offline too

  useEffect(registerServiceWorker, []);

  // Once mounted, the navigator stays mounted while loading so screens keep their state and errors.
  return (
    <View style={{ flex: 1, backgroundColor: color.paper }}>
      {showNavigator ? (
        // The screens stay mounted under the loading and "can't reach the server" cover; nobody should tab into them.
        <View {...({ inert: gate.spinner || gate.serverError } as object)} aria-hidden={gate.spinner || gate.serverError} style={{ flex: 1 }}>
          <Tabs
            tabBar={({ insets }) => <NavBar tabs={gate.exec} more={gate.owner} wide={wide} insets={insets} />}
            screenOptions={{
              headerShown: false,
              sceneStyle: { backgroundColor: color.paper },
              tabBarPosition: wide && gate.exec ? 'left' : 'bottom',
            }}
          >
            <Tabs.Protected guard={gate.auth}>
              <Tabs.Screen name="(auth)" />
            </Tabs.Protected>
            <Tabs.Protected guard={gate.setup}>
              <Tabs.Screen name="(setup)" />
            </Tabs.Protected>
            <Tabs.Protected guard={gate.member}>
              <Tabs.Screen name="(member)" />
            </Tabs.Protected>
            <Tabs.Protected guard={gate.exec}>
              <Tabs.Screen name="(exec)" />
            </Tabs.Protected>
          </Tabs>
        </View>
      ) : null}
      <StatusOverlay spinner={gate.spinner} serverError={gate.serverError} />
    </View>
  );
}
