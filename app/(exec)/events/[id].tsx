import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSession } from '@/auth/useSession';
import { deleteEvent, OWNER_ONLY_DELETE, updateEvent, useAttendance } from '@/data/events';
import { EventForm } from '@/exec/EventForm';
import { formatDay } from '@/exec/formatDay';
import { saveErrorText } from '@/exec/saveError';
import { useSaving } from '@/exec/useSaving';
import { doorTime } from '@/scan/doorResult';
import { unlockSound } from '@/scan/feedback';
import { Button } from '@/ui/form';
import { Banner, ConfirmSheet, EmptyNote, EmptyState, ListRow, ScreenHeader, ScrollPage, SectionTitle, Skeleton, SkeletonGroup, SkeletonRows, Stat, TwoColumn, useWide } from '@/ui/kit';
import { color, radius, space, type, width } from '@/ui/theme';

export default function EventDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const wide = useWide();
  const { user } = useSession();
  const { event, members, nonMemberCount, loading, error, missing } = useAttendance(id);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const { busy, run } = useSaving();

  const toEvents = () => router.dismissTo('/events');
  const back = { label: 'Back to events', onPress: toEvents };

  // `busy`: while it is being deleted here, the live event disappears a moment before the page is left.
  if (missing && !busy) {
    return (
      <ScrollPage>
        <ScreenHeader title="Event" back={back} />
        <EmptyState icon="calendar" title="This event doesn't exist" hint="It may have been deleted, or the link is wrong." />
      </ScrollPage>
    );
  }
  if (!event) {
    return (
      <ScrollPage>
        <ScreenHeader title="Event" back={back} />
        {error ? (
          <EmptyState icon="offline" title="Couldn't load this event" hint="Check your connection. It shows up as soon as you're back online." />
        ) : (
          <>
            <SkeletonGroup label="Loading event" style={styles.stats}>
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} width="31%" height={80} round={radius.md} />
              ))}
            </SkeletonGroup>
            <SkeletonRows avatar={false} label="Loading check-ins" />
          </>
        )}
      </ScrollPage>
    );
  }

  const save = async (fields: { name: string; date: string }) => {
    try {
      await updateEvent(id, fields);
      setEditing(false);
      return null;
    } catch (e) {
      return saveErrorText(e, "Couldn't save the event.", true);
    }
  };

  const remove = () =>
    run('delete', async () => {
      setDeleteError(null);
      try {
        await deleteEvent(id);
        toEvents();
      } catch (e) {
        const notOwner = e instanceof Error && e.message === OWNER_ONLY_DELETE;
        setDeleteError(notOwner ? OWNER_ONLY_DELETE : saveErrorText(e, "Couldn't delete the event.", true));
      }
    });

  const count = (n: number) => (loading ? '–' : n);
  const side = editing ? (
    <>
      <SectionTitle>Edit event</SectionTitle>
      <EventForm initial={{ name: event.name, date: event.date }} submitLabel="Save changes" onSave={save} onCancel={() => setEditing(false)} />
    </>
  ) : (
    <>
      <View style={styles.stats}>
        <Stat label="Members" value={count(members.length)} />
        <Stat label="Non-members" value={count(nonMemberCount)} />
        <Stat label="Total" value={count(members.length + nonMemberCount)} />
      </View>
      <Button
        label="Start scanning"
        icon="scan"
        onPress={() => {
          unlockSound();
          router.push(`/events/${id}/scan`);
        }}
      />
      <View style={styles.manage}>
        <Button label="Edit event" variant="quiet" compact onPress={() => setEditing(true)} />
        {user?.role === 'owner' ? (
          <Button label="Delete event" variant="quiet" compact onPress={() => { setDeleteError(null); setDeleting(true); }} />
        ) : null}
      </View>
    </>
  );

  const main = (
    <View>
      <SectionTitle>Checked in</SectionTitle>
      {loading ? (
        <SkeletonRows avatar={false} label="Loading check-ins" />
      ) : members.length === 0 ? (
        <EmptyNote>{error ? "Couldn't load the check-ins." : 'No members checked in yet.'}</EmptyNote>
      ) : (
        members.map((m) => (
          <ListRow key={m.uid} title={m.name} status={<Text style={styles.time}>{m.scannedAt ? doorTime(m.scannedAt.toDate()) : ''}</Text>} />
        ))
      )}
    </View>
  );

  return (
    <ScrollPage max={wide ? width.wide : width.list}>
      <ScreenHeader title={event.name} sub={formatDay(event.date)} back={back} />
      {error ? <Banner icon="offline" text="No connection. These numbers may be out of date." /> : null}
      <TwoColumn side={side} main={main} sideWidth={360} />
      <ConfirmSheet
        visible={deleting}
        title={`Delete ${event.name}?`}
        body={`This deletes the event and its ${members.length === 1 ? '1 check-in' : `${members.length} check-ins`} for good. You can't undo it.`}
        confirmLabel="Delete event"
        cancelLabel="Keep event"
        destructive
        busy={busy !== null}
        error={deleteError}
        onConfirm={() => void remove()}
        onCancel={() => setDeleting(false)}
      />
    </ScrollPage>
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', justifyContent: 'space-between', gap: space.sm },
  manage: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  time: { ...type.bodyStrong, color: color.ink, fontVariant: ['tabular-nums'] },
});
