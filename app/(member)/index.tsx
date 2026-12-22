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
import { CardSkeleton, EmptyState, MenuRow, ScrollPage, useWide } from '@/ui/kit';
import { color, space, type, width } from '@/ui/theme';

export default function MemberHome() {
  const [attempt, setAttempt] = useState(0);
  // A new key starts everything over, listeners included.
  return <Card key={attempt} onRetry={() => setAttempt((n) => n + 1)} />;
}

const GUIDANCE: Partial<Record<string, string>> = {
  pending: 'Show this to an exec to pay (cash or e-transfer).',
  expired: 'Expired. Renew with an exec.',
};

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

  const guidance = card ? GUIDANCE[card.status] : undefined;
  const photoLine = !user?.pendingPhotoPath
    ? null
    : user.photoPath
      ? 'Your new photo is waiting for approval.'
      : 'Your photo is waiting for approval.';

  return (
    <ScrollPage center max={wide ? width.wide : width.form}>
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
          {guidance ? <Text style={styles.guidance}>{guidance}</Text> : null}
          {photoLine ? <Text style={styles.line}>{photoLine}</Text> : null}
          {guidance && !verification.verified ? <VerifyEmail address={user?.email} verification={verification} /> : null}
          {card ? <AddToHomeScreen /> : null}
          <View>
            <MenuRow icon="search" label="Partners and discounts" href={'/partners' as Href} />
            {card ? (
              <MenuRow icon="camera" label="Change photo" href="/photo" hint={user && !user.photoPath && !user.pendingPhotoPath ? 'Your card has no photo yet. Add one here.' : undefined} />
            ) : null}
          </View>
          <SignOut />
        </View>
      </View>
    </ScrollPage>
  );
}

const styles = StyleSheet.create({
  layout: { width: '100%', gap: space.lg },
  layoutWide: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xxxl },
  card: { width: '100%', maxWidth: width.card, alignSelf: 'center' },
  side: { width: '100%', maxWidth: width.card, alignSelf: 'center', gap: space.lg },
  sideWide: { flex: 1 },
  guidance: { ...type.lead, color: color.ink, textAlign: 'center' },
  line: { ...type.body, color: color.muted, textAlign: 'center' },
});
