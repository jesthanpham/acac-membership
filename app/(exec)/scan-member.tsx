import { useIsFocused, useRouter, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useSession } from '@/auth/useSession';
import { decodeMemberQr } from '@/domain/qr';
import { useWakeLock } from '@/pwa/useWakeLock';
import { CameraError, type CameraProblem } from '@/scan/CameraError';
import { QrScanner } from '@/scan/QrScanner';
import { Viewfinder } from '@/scan/Viewfinder';
import { goBack } from '@/ui/goBack';
import { Notice, Page, ScreenHeader } from '@/ui/kit';

const NOT_CARD_MS = 2000;

export default function ScanMember() {
  const router = useRouter();
  const { uid: execUid, status: session } = useSession();
  const [notCard, setNotCard] = useState(false);
  const [cameraProblem, setCameraProblem] = useState<CameraProblem | null>(null);
  const focused = useIsFocused();
  const handled = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useWakeLock(focused);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  // The Stack keeps this screen mounted under the member's page, with the camera off. Read cards again on return.
  useEffect(
    () => () => {
      handled.current = false;
    },
    [focused],
  );

  const onScan = (text: string) => {
    if (!focused || handled.current) return;
    if (timer.current) clearTimeout(timer.current);
    const uid = decodeMemberQr(text);
    if (uid) {
      handled.current = true;
      setNotCard(false);
      router.push(`/members/${uid}?from=scan` as Href);
      return;
    }
    setNotCard(true);
    timer.current = setTimeout(() => setNotCard(false), NOT_CARD_MS);
  };

  return (
    <Page>
      <ScreenHeader title="Scan card" back={{ label: 'Back', onPress: () => goBack(router, '/members' as Href) }} />
      {execUid ? (
        <Viewfinder aim={focused && !cameraProblem} error={notCard ? 'Not an ACAC card' : null}>
          {cameraProblem ? (
            <CameraError problem={cameraProblem} onRetry={() => setCameraProblem(null)} />
          ) : focused ? (
            <QrScanner onScan={onScan} onError={setCameraProblem} />
          ) : null}
        </Viewfinder>
      ) : session === 'loading' ? (
        // A reloaded page on a weak signal: say so instead of showing a blank page.
        <Notice>Connecting…</Notice>
      ) : (
        <Notice tone="error">Sign in again to look people up.</Notice>
      )}
    </Page>
  );
}
