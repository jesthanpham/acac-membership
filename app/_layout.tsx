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
import { useBrandFonts } from '@/ui/fonts';
import { useWide } from '@/ui/kit';
import { color, font, radius, space } from '@/ui/theme';
import { installWebGlobals } from '@/ui/webGlobals';

// Catch the browser's install prompt even if it fires before the card screen mounts.
startCapturingInstallPrompt();
installWebGlobals();

const tabBar = {
  height: 56,
  backgroundColor: color.surface,
  borderTopWidth: 2,
  borderTopColor: color.ink,
  paddingHorizontal: space.sm,
} as const;

const sideBar = {
  width: 220,
  minWidth: 220,
  maxWidth: 220,
  flexGrow: 0,
  flexBasis: 220,
  backgroundColor: color.seal,
  borderRightWidth: 0,
  paddingTop: space.xl,
  paddingHorizontal: space.md,
} as const;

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
  useBrandFonts(); // never blocks: text uses the system font until the bundled one is ready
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
    <View style={{ flex: 1, backgroundColor: color.paper }}>
      {showNavigator ? (
        <Tabs
          screenOptions={{
            headerShown: false,
            sceneStyle: { backgroundColor: color.paper },
            tabBarPosition: wide ? 'left' : 'bottom',
            tabBarStyle: gate.exec ? (wide ? sideBar : tabBar) : { display: 'none' },
            tabBarActiveTintColor: wide ? color.onDark : color.forest,
            tabBarActiveBackgroundColor: wide ? color.forest : undefined,
            tabBarInactiveTintColor: wide ? color.onSeal : color.muted,
            tabBarLabelStyle: { fontFamily: font.bold, fontSize: 15 },
            tabBarItemStyle: wide ? { minHeight: 48, borderRadius: radius.md, justifyContent: 'center', paddingHorizontal: space.md, marginBottom: space.xs } : { minHeight: 48, justifyContent: 'center' },
            tabBarIcon: () => null,
            tabBarIconStyle: { display: 'none' },
          }}
        >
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
