import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import type { MemberListRow } from '@/data/memberships';
import { filterMembers } from '@/domain/memberSearch';
import { ExportPayments, type ExportNote } from '@/exec/ExportPayments';
import { useMemberList } from '@/exec/useMemberList';
import { Avatar } from '@/ui/Avatar';
import { Button, Field } from '@/ui/form';
import { Banner, Chip, EmptyState, Flag, ListRow, Notice, Page, ScreenHeader, SkeletonRows, StatusBadge, TwoColumn, useWide } from '@/ui/kit';
import { color, space, type, width } from '@/ui/theme';

type Filter = 'all' | 'unpaid' | 'photos';
const FILTERS: Record<Filter, { label: string; keep: (m: MemberListRow) => boolean }> = {
  all: { label: 'All', keep: () => true },
  unpaid: { label: 'Not paid', keep: (m) => !m.paid },
  photos: { label: 'Photos waiting', keep: (m) => !!m.pendingPhotoPath },
};
const KEYS = Object.keys(FILTERS) as Filter[];

export default function Members() {
  const router = useRouter();
  const wide = useWide();
  const { rows, failed, retry } = useMemberList();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [note, setNote] = useState<ExportNote | null>(null);

  const shown = useMemo(() => filterMembers((rows ?? []).filter(FILTERS[filter].keep), q), [rows, filter, q]);
  const search = q.trim();

  const tools = (
    <>
      <Field label="Search" accessibilityLabel="Search" icon="search" value={q} onChangeText={setQ} placeholder="Name or email" autoCapitalize="none" autoCorrect={false} />
      <View style={styles.chips}>
        {KEYS.map((k) => (
          <Chip key={k} label={FILTERS[k].label} count={rows?.filter(FILTERS[k].keep).length} selected={filter === k} onPress={() => setFilter(k)} />
        ))}
      </View>
    </>
  );

  const top = (
    <View>
      <View style={styles.summary}>
        <Text style={styles.count}>{rows ? `${shown.length} ${shown.length === 1 ? 'person' : 'people'}` : ''}</Text>
        <ExportPayments onNote={setNote} />
      </View>
      {note ? (
        <View accessibilityLiveRegion="polite">
          <Notice tone={note.tone}>{note.text}</Notice>
        </View>
      ) : null}
      {rows && failed ? <Banner icon="offline" text="Couldn't refresh. This list may be out of date." actionLabel="Retry" onAction={retry} /> : null}
    </View>
  );

  const empty = search ? (
    <EmptyState
      icon="search"
      title={`Nobody matches “${search}”`}
      hint={filter === 'all' ? 'Check the spelling, or try their email.' : `Only looking in “${FILTERS[filter].label}”.`}
      actionLabel={filter === 'all' ? undefined : 'Search everyone'}
      onAction={() => setFilter('all')}
    />
  ) : filter === 'unpaid' && rows?.length ? (
    <EmptyState icon="check" title="Everyone has paid" />
  ) : filter === 'photos' ? (
    <EmptyState icon="camera" title="No photos waiting" />
  ) : (
    <EmptyState icon="people" title="No members yet" hint="People show up here once they join." />
  );

  const list = rows ? (
    <FlatList
      data={shown}
      keyExtractor={(m) => m.uid}
      keyboardShouldPersistTaps="handled"
      initialNumToRender={12}
      windowSize={5}
      ListHeaderComponent={top}
      ListEmptyComponent={empty}
      renderItem={({ item }) => (
        <ListRow
          title={item.name}
          meta={item.email}
          leading={<Avatar name={item.name} photoPath={item.photoPath} />}
          status={<StatusBadge status={item.paid ? 'active' : 'unpaid'} />}
          onPress={() => router.push(`/members/${item.uid}`)}
        >
          {item.pendingPhotoPath ? <Flag>Photo waiting</Flag> : null}
        </ListRow>
      )}
    />
  ) : (
    <>
      {top}
      {failed ? (
        <EmptyState icon="offline" title="Couldn't load members" hint="Check your connection and try again." actionLabel="Retry" onAction={retry} />
      ) : (
        <SkeletonRows label="Loading members" />
      )}
    </>
  );

  return (
    <Page max={wide ? width.wide : width.list}>
      <ScreenHeader title="Members" right={<Button label="Scan card" icon="scan" compact onPress={() => router.push('/scan-member')} />} />
      <TwoColumn fill side={tools} main={list} />
    </Page>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  summary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  count: { ...type.small, color: color.muted, fontVariant: ['tabular-nums'] },
});
