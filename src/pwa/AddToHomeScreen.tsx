import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { getInstallEvent, setInstallEvent, startCapturingInstallPrompt, subscribeInstallEvent } from './installPrompt';

export const DISMISS_KEY = 'acac.a2hs.dismissedAt';
const HIDE_MS = 30 * 24 * 60 * 60 * 1000;

function isStandalone(): boolean {
  const w = window as any;
  return Boolean(w.matchMedia?.('(display-mode: standalone)').matches || w.navigator?.standalone);
}

function isIosSafari(): boolean {
  const nav = window.navigator as any;
  const ua: string = nav?.userAgent ?? '';
  // iPadOS Safari reports itself as a Mac, but a Mac has no touch screen.
  if (nav?.platform === 'MacIntel' && nav?.maxTouchPoints > 1) return true;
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
    setLocalEvent(getInstallEvent());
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
          <Pressable accessibilityRole="button" onPress={install} style={styles.primary}>
            <Text style={styles.primaryText}>Install</Text>
          </Pressable>
        </>
      ) : (
        <Text style={styles.text}>To keep your card handy, tap Share → Add to Home Screen.</Text>
      )}
      <Pressable accessibilityRole="button" onPress={dismiss} style={styles.secondary}>
        <Text style={styles.secondaryText}>Not now</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', gap: 6, maxWidth: 380, width: '100%', alignSelf: 'center' },
  text: { fontSize: 14, color: '#444', textAlign: 'center' },
  primary: { backgroundColor: '#2f6f55', borderRadius: 8, paddingVertical: 6, paddingHorizontal: 16 },
  primaryText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  secondary: { paddingVertical: 4, paddingHorizontal: 8 },
  secondaryText: { color: '#0b57d0', fontSize: 14 },
});
