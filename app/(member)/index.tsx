import { type Href, useIsFocused } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSession } from '@/auth/useSession';
import { MembershipCard } from '@/card/MembershipCard';
import { SignOut } from '@/member/SignOut';
import { useCardData } from '@/member/useCardData';
import { useEmailVerification } from '@/member/useEmailVerification';
import { useImportClaim } from '@/member/useImportClaim';
import { VerifyEmail } from '@/member/VerifyEmail';
import { AddToHomeScreen } from '@/pwa/AddToHomeScreen';
import { useWakeLock } from '@/pwa/useWakeLock';
import { CardSkeleton, EmptyState, MenuGroup, MenuRow, ScrollPage, useWide } from '@/ui/kit';
import { color, space, type, width } from '@/ui/theme';
import { E_TRANSFER } from '@/ui/words';

export default function MemberHome() {
  const [attempt, setAttempt] = useState(0);
  // A new key starts everything over, listeners included.
  return <Card key={attempt} onRetry={() => setAttempt((n) => n + 1)} />;
}

function Card({ onRetry }: { onRetry: () => void }) {
  const session = useSession();
  const { user, uid } = session;
  const { card, liveStatus, confirmed, failed } = useCardData(session);
  const verification = useEmailVerification(uid);
  useImportClaim({ uid, active: liveStatus === 'active', confirmed, verified: verification.verified });
  // Execs keep this tab mounted under the others; only hold the screen awake while it is in front.
  const focused = useIsFocused();
  useWakeLock(focused && card !== null);
  const wide = useWide();

  // The card itself says to show it to an exec.
  const owes = card?.status === 'pending' || card?.status === 'expired';

  return (
    <ScrollPage card center={wide} max={wide ? width.wide : width.form}>
      <View style={[styles.layout, wide && styles.layoutWide]}>
        <View style={styles.card}>
          {card ? (
            <MembershipCard {...card} />
          ) : failed ? (
            <EmptyState icon="offline" title="Can't load your card." hint="Check your connection." actionLabel="Retry" onAction={onRetry} />
          ) : (
            <CardSkeleton />
          )}
        </View>
        <View style={[styles.side, wide && styles.sideWide]}>
          {owes ? <Text style={styles.guidance}>Cash or {E_TRANSFER}.</Text> : null}
          {user?.pendingPhotoPath ? <Text style={styles.line}>Photo waiting for approval.</Text> : null}
          {owes && !verification.verified ? <VerifyEmail address={user?.email} verification={verification} /> : null}
          {card ? <AddToHomeScreen /> : null}
          <MenuGroup>
            <MenuRow label="Partners and discounts" href={'/partners' as Href} />
            {card ? (
              <MenuRow label="Change photo" href="/photo" hint={user && !user.photoPath && !user.pendingPhotoPath ? 'Your card has no photo yet. Add one here.' : undefined} />
            ) : null}
          </MenuGroup>
          <SignOut />
        </View>
      </View>
    </ScrollPage>
  );
}

const styles = StyleSheet.create({
  layout: { width: '100%', gap: space.md },
  layoutWide: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xxxl },
  card: { width: '100%', maxWidth: width.card, alignSelf: 'center' },
  side: { width: '100%', maxWidth: width.card, alignSelf: 'center', gap: space.md },
  sideWide: { flex: 1 },
  guidance: { ...type.body, color: color.ink, textAlign: 'center' },
  line: { ...type.body, color: color.muted, textAlign: 'center' },
});
