import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/ui/form';
import { TextButton } from '@/ui/kit';
import { color, hairline, radius, space, type, width } from '@/ui/theme';
import { getInstallEvent, setInstallEvent, startCapturingInstallPrompt, subscribeInstallEvent } from './installPrompt';

export const DISMISS_KEY = 'acac.a2hs.dismissedAt';
const HIDE_MS = 30 * 24 * 60 * 60 * 1000;

/** Safari's own flag for a page opened from the home screen. */
type SafariNavigator = Navigator & { standalone?: boolean };

const INSTALLED = '(display-mode: standalone), (display-mode: minimal-ui)';

function isStandalone(): boolean {
  return window.matchMedia?.(INSTALLED).matches === true || (window.navigator as SafariNavigator).standalone === true;
}

function isIosSafari(): boolean {
  const nav = window.navigator;
  const ua = nav.userAgent;
  // iPadOS Safari reports itself as a Mac, but a Mac has no touch screen.
  if (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1) return true;
  return /iPhone|iPad|iPod/.test(ua) && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
}

function recentlyDismissed(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY));
    return Boolean(at) && Date.now() - at < HIDE_MS;
  } catch {
    return false;
  }
}

/** A small hint under the card: iOS Safari instructions, or an Install button where the browser offers one. */
export function AddToHomeScreen() {
  const web = Platform.OS === 'web' && typeof window !== 'undefined';
  const [hidden, setHidden] = useState(() => !web || isStandalone() || recentlyDismissed());
  const [ios] = useState(() => web && isIosSafari());
  if (web) startCapturingInstallPrompt();
  const [installEvent, setLocalEvent] = useState(() => (web ? getInstallEvent() : null));

  useEffect(() => {
    if (!web || hidden) return;
    return subscribeInstallEvent(setLocalEvent);
  }, [web, hidden]);

  if (hidden || (!ios && !installEvent)) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // Storage blocked: it just comes back next visit.
    }
    setHidden(true);
  };

  const install = async () => {
    const e = installEvent;
    setInstallEvent(null);
    try {
      await e?.prompt();
    } catch {
      // The browser refused to show the prompt; nothing to do.
    }
  };

  return (
    <View style={styles.box}>
      {installEvent ? (
        <>
          <Text style={styles.text}>Keep your card on your home screen.</Text>
          <Button label="Install" compact onPress={install} />
        </>
      ) : (
        <Text style={styles.text}>To keep your card handy, tap Share → Add to Home Screen.</Text>
      )}
      <TextButton label="Not now" tone="muted" onPress={dismiss} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: space.sm,
    maxWidth: width.card,
    width: '100%',
    alignSelf: 'center',
    borderWidth: hairline,
    borderColor: color.lineCard,
    borderRadius: radius.lg,
    padding: space.md,
    backgroundColor: color.surface,
  },
  text: { ...type.body, color: color.ink },
});
