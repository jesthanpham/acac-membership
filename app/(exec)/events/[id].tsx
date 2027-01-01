import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRole } from '@/auth/useRole';
import { useSession } from '@/auth/useSession';
import { CHECKIN_CHANGED, deleteEvent, OWNER_ONLY_DELETE, undoCheckIn, updateEvent, useAttendance } from '@/data/events';
import { mayDo } from '@/domain/roles';
import { EventForm } from '@/exec/EventForm';
import { formatDay } from '@/exec/formatDay';
import { saveErrorText } from '@/exec/saveError';
import { useSaving } from '@/exec/useSaving';
import { reportFailure } from '@/report/reportFailure';
import { doorTime } from '@/scan/doorResult';
import { unlockSound } from '@/scan/feedback';
import { forgetCheckIn } from '@/scan/timedOutCheckIns';
import type { CheckinDoc } from '@/types';
import { Button } from '@/ui/form';
import { ConfirmSheet, EmptyNote, EmptyState, ListRow, OfflineBanner, OfflineState, ScreenHeader, ScrollPage, SectionTitle, Skeleton, SkeletonGroup, SkeletonRows, Stat, TwoColumn, useWide } from '@/ui/kit';
import { color, radius, space, type, width } from '@/ui/theme';

export default function EventDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const wide = useWide();
  const { uid: execUid } = useSession();
  const mayEdit = mayDo(useRole(), 'editEvents');
  const { event, members, nonMemberCount, loading, error, offline, missing } = useAttendance(id);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // The check-in as it was when Undo was tapped: the live list can change under the sheet.
  const [undoing, setUndoing] = useState<CheckinDoc | null>(null);
  const [undoError, setUndoError] = useState<string | null>(null);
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
        ) : offline ? (
          <OfflineState />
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
      reportFailure('eventSave', e);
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
        if (!notOwner) reportFailure('eventDelete', e);
        setDeleteError(notOwner ? OWNER_ONLY_DELETE : saveErrorText(e, "Couldn't delete the event.", true));
      }
    });

  const undo = (checkin: CheckinDoc) =>
    run('undo', async () => {
      setUndoError(null);
      try {
        await undoCheckIn(id, checkin, execUid ?? '');
        forgetCheckIn(id, checkin.uid);
        setUndoing(null);
      } catch (e) {
        const changed = e instanceof Error && e.message === CHECKIN_CHANGED;
        if (!changed) reportFailure('checkInUndo', e);
        setUndoError(changed ? CHECKIN_CHANGED : saveErrorText(e, "Couldn't undo the check-in.", true));
      }
    });

  /** An empty list may just not have arrived. */
  const unknown = loading || (offline && members.length === 0);
  const count = (n: number) => (unknown ? '–' : n);
  const checkIns = unknown ? 'check-ins' : members.length === 1 ? '1 check-in' : `${members.length} check-ins`;
  const side = editing ? (
    <>
      <SectionTitle>Edit event</SectionTitle>
      <EventForm initial={{ name: event.name, date: event.date }} submitLabel="Save changes" onSave={save} onCancel={() => setEditing(false)} />
    </>
  ) : (
    <>
      <View style={styles.stats}>
        <Stat label="Members" value={count(members.length)} />
        <Stat label="Non-members" value={loading ? '–' : (nonMemberCount ?? '–')} />
        <Stat label="Total" value={nonMemberCount === undefined ? '–' : count(members.length + nonMemberCount)} />
      </View>
      <Button
        label="Start scanning"
        icon="scan"
        onPress={() => {
          unlockSound();
          router.push(`/events/${id}/scan`);
        }}
      />
      {mayEdit ? (
        <View style={styles.manage}>
          <Button label="Edit event" variant="quiet" compact onPress={() => setEditing(true)} />
          <Button label="Delete event" variant="quiet" compact onPress={() => { setDeleteError(null); setDeleting(true); }} />
        </View>
      ) : null}
    </>
  );

  const main = (
    <View>
      <SectionTitle>Checked in</SectionTitle>
      {loading ? (
        <SkeletonRows avatar={false} label="Loading check-ins" />
      ) : members.length === 0 ? (
        <EmptyNote>{error ? "Couldn't load the check-ins." : offline ? "No connection. Check-ins show up when you're back online." : 'No members checked in yet.'}</EmptyNote>
      ) : (
        members.map((m) => (
          <ListRow
            key={m.uid}
            title={m.name}
            status={<Text style={styles.time}>{m.scannedAt ? doorTime(m.scannedAt.toDate()) : ''}</Text>}
            trailing={
              <Button
                label="Undo"
                accessibilityLabel={`Undo check-in for ${m.name}`}
                variant="quiet"
                compact
                disabled={!m.scannedAt || busy !== null}
                onPress={() => { setUndoError(null); setUndoing(m); }}
              />
            }
          />
        ))
      )}
    </View>
  );

  return (
    <ScrollPage max={wide ? width.wide : width.list}>
      <ScreenHeader title={event.name} sub={formatDay(event.date)} back={back} />
      {error || offline ? <OfflineBanner /> : null}
      <TwoColumn side={side} main={main} sideWidth={360} />
      <ConfirmSheet
        visible={undoing !== null}
        title={`Undo ${undoing?.name}'s check-in?`}
        body={`${undoing?.name} was checked in at ${undoing?.scannedAt ? doorTime(undoing.scannedAt.toDate()) : ''}. Once undone they can be scanned again. It is recorded under your account.`}
        confirmLabel="Undo check-in"
        cancelLabel="Keep it"
        destructive
        busy={busy !== null}
        error={undoError}
        onConfirm={() => { if (undoing) void undo(undoing); }}
        onCancel={() => setUndoing(null)}
      />
      <ConfirmSheet
        visible={deleting}
        title={`Delete ${event.name}?`}
        body={`This deletes the event and its ${checkIns} for good. You can't undo it.`}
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
