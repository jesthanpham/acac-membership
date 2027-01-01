import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSession } from '@/auth/useSession';
import { isPaid } from '@/domain/cardStatus';
import { formatMemberNo } from '@/domain/memberNo';
import { isExecRole, mayDo } from '@/domain/roles';
import { MemberPayment } from '@/exec/MemberPayment';
import { MemberPhotos, useShownPhoto } from '@/exec/MemberPhotos';
import { MemberRole } from '@/exec/MemberRole';
import { useMember, type Note, type SectionProps } from '@/exec/useMember';
import type { MembershipDoc } from '@/types';
import { goBack } from '@/ui/goBack';
import { Banner, EmptyState, LiveRegion, Notice, ScreenHeader, ScrollPage, SkeletonRows, StatusBadge, TwoColumn, useWide } from '@/ui/kit';
import { space, width } from '@/ui/theme';

type Back = { label: string; onPress: () => void };

/** The booth scanner opens this page with `?from=scan`; everything else comes from the list. */
function backTo(router: ReturnType<typeof useRouter>, from: string | undefined): Back {
  return from === 'scan'
    ? { label: 'Back to scan', onPress: () => goBack(router, '/scan-member') }
    : { label: 'Back to members', onPress: () => router.dismissTo('/members') };
}

export default function MemberDetail() {
  const { uid, from } = useLocalSearchParams<{ uid: string; from?: string }>();
  const router = useRouter();
  const wide = useWide();
  const back = backTo(router, from);
  const { uid: execUid, user } = useSession();
  const { data, failed, year, busy, reload, change } = useMember(uid);
  const [photoAttempt, setPhotoAttempt] = useState(0);
  const max = wide ? width.wide : width.list;

  if (!data?.member || !execUid || !user) {
    return (
      <ScrollPage max={max}>
        <ScreenHeader title="Member" back={back} />
        {data && !data.member ? (
          <EmptyState icon="people" title="Member not found" hint="Their account may have been removed." />
        ) : failed ? (
          <EmptyState icon="offline" title="Couldn't load this member" hint="Check your connection and try again." actionLabel="Retry" onAction={() => void reload()} />
        ) : (
          <SkeletonRows rows={4} label="Loading member" />
        )}
      </ScrollPage>
    );
  }
  return (
    <ScrollPage max={max}>
      <Body
        // A new key reads the photos again.
        key={`${uid} ${photoAttempt}`}
        back={back}
        uid={uid}
        member={data.member}
        membership={data.membership}
        year={year}
        exec={{ uid: execUid, name: user.name, owner: user.role === 'owner', undoAny: mayDo(user.role, 'undoAnyPayment') }}
        busy={busy}
        change={change}
        outdated={failed}
        onReload={() => void reload()}
        onRetryPhoto={() => setPhotoAttempt((n) => n + 1)}
      />
    </ScrollPage>
  );
}

type BodyProps = Omit<SectionProps, 'onNote'> & {
  back: Back;
  membership: MembershipDoc | null;
  year: string;
  outdated: boolean;
  onReload: () => void;
  onRetryPhoto: () => void;
};

function Body({ back, membership, year, outdated, onReload, onRetryPhoto, ...shared }: BodyProps) {
  const { member } = shared;
  const [note, setNote] = useState<Note | null>(null);
  const current = useShownPhoto(member.photoPath ?? null);
  const waiting = useShownPhoto(member.pendingPhotoPath ?? null);
  const section = { ...shared, onNote: setNote };
  return (
    <>
      <ScreenHeader
        title={member.name}
        sub={member.email}
        sub2={`Member no. ${formatMemberNo(member.memberNo) ?? 'None yet'}`}
        back={back}
        right={
          <View style={styles.badges}>
            <StatusBadge status={isPaid(membership) ? 'active' : 'unpaid'} />
            {isExecRole(member.role) ? <StatusBadge status={member.role === 'owner' ? 'owner' : 'exec'} /> : null}
          </View>
        }
      />
      {outdated ? <Banner icon="offline" text="Couldn't refresh. This page may be out of date." actionLabel="Retry" onAction={onReload} /> : null}
      <LiveRegion>{note ? <Notice tone={note.tone}>{note.text}</Notice> : null}</LiveRegion>
      <TwoColumn
        sideWidth={380}
        side={<MemberPhotos {...section} current={current} waiting={waiting} onRetry={onRetryPhoto} />}
        main={
          <>
            <MemberPayment {...section} membership={membership} year={year} waiting={waiting} />
            <MemberRole {...section} />
          </>
        }
      />
    </>
  );
}

const styles = StyleSheet.create({
  badges: { gap: space.xs },
});
