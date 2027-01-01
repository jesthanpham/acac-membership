import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useRole } from '@/auth/useRole';
import { useSession } from '@/auth/useSession';
import { createEvent, useEvents } from '@/data/events';
import { SaveTimeoutError } from '@/data/saving';
import { mayDo } from '@/domain/roles';
import { torontoDate } from '@/domain/torontoTime';
import { EventForm } from '@/exec/EventForm';
import { formatDay } from '@/exec/formatDay';
import { saveErrorText } from '@/exec/saveError';
import { reportFailure } from '@/report/reportFailure';
import { Button } from '@/ui/form';
import { EmptyState, ListRow, OfflineBanner, OfflineState, ScreenHeader, ScrollPage, SectionTitle, SkeletonRows, TwoColumn, useWide } from '@/ui/kit';
import { width } from '@/ui/theme';

export default function Events() {
  const router = useRouter();
  const wide = useWide();
  const { uid } = useSession();
  const { events, loaded, error, offline } = useEvents();
  const [adding, setAdding] = useState(false);
  /** Counts created events, to empty the form after each one. */
  const [created, setCreated] = useState(0);
  const today = torontoDate();
  const mayEdit = mayDo(useRole(), 'editEvents');

  const create = async ({ name, date }: { name: string; date: string }) => {
    if (!uid) return 'Sign in again to create an event.';
    try {
      const id = await createEvent(name, date, uid);
      setAdding(false);
      setCreated((n) => n + 1);
      router.push(`/events/${id}`);
      return null;
    } catch (e) {
      reportFailure('eventCreate', e);
      if (e instanceof SaveTimeoutError && e.mayHaveSaved) return "No connection, so we can't tell if that was saved. Look for it in the list before you try again.";
      return saveErrorText(e, "Couldn't create the event.", true);
    }
  };

  const form =
    mayEdit && (wide || adding) ? (
      <>
        <SectionTitle>New event</SectionTitle>
        <EventForm key={created} initial={{ name: '', date: today }} submitLabel="Create event" onSave={create} onCancel={wide ? undefined : () => setAdding(false)} />
      </>
    ) : null;

  const list = events.length ? (
    <View>
      {error || offline ? <OfflineBanner /> : null}
      {events.map((e) => (
        <ListRow key={e.id} title={e.name} meta={e.date === today ? `Today · ${formatDay(e.date)}` : formatDay(e.date)} chevron onPress={() => router.push(`/events/${e.id}`)} />
      ))}
    </View>
  ) : error ? (
    <EmptyState icon="offline" title="Couldn't load events" hint="Check your connection. The list shows up as soon as you're back online." />
  ) : offline ? (
    <OfflineState />
  ) : !loaded ? (
    <SkeletonRows avatar={false} label="Loading events" />
  ) : (
    <EmptyState icon="calendar" title="No events yet" hint={mayEdit ? 'Create one to start checking people in at the door.' : 'They show up here once an owner creates one.'} />
  );

  return (
    <ScrollPage max={wide ? width.wide : width.list}>
      <ScreenHeader title="Events" right={!mayEdit || wide || adding ? null : <Button label="New event" compact onPress={() => setAdding(true)} />} />
      {form ? <TwoColumn side={form} main={list} /> : list}
    </ScrollPage>
  );
}
