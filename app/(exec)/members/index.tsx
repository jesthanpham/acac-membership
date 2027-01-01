import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { useRole } from '@/auth/useRole';
import type { MemberListRow } from '@/data/memberships';
import { filterMembers } from '@/domain/memberSearch';
import { mayDo } from '@/domain/roles';
import { ExportPayments, type ExportNote } from '@/exec/ExportPayments';
import { memberList, MemberRow } from '@/exec/MemberRow';
import { useMemberList } from '@/exec/useMemberList';
import { Button, Field } from '@/ui/form';
import { Banner, EmptyState, LiveRegion, Notice, Page, ScreenHeader, SkeletonRows, TextTab, TextTabs, TwoColumn, useWide } from '@/ui/kit';
import { color, hairline, space, touch, type, width } from '@/ui/theme';

type Filter = 'all' | 'unpaid' | 'photos';
const FILTERS: Record<Filter, { label: string; keep: (m: MemberListRow) => boolean }> = {
  all: { label: 'All', keep: () => true },
  unpaid: { label: 'Not paid yet', keep: (m) => !m.paid },
  photos: { label: 'Photos waiting', keep: (m) => !!m.pendingPhotoPath },
};
const KEYS = Object.keys(FILTERS) as Filter[];

export default function Members() {
  const router = useRouter();
  const wide = useWide();
  const mayExport = mayDo(useRole(), 'exportPayments');
  const { rows, failed, retry } = useMemberList();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [note, setNote] = useState<ExportNote | null>(null);

  const shown = useMemo(() => filterMembers((rows ?? []).filter(FILTERS[filter].keep), q), [rows, filter, q]);
  const search = q.trim();

  const tools = (
    <>
      <Field label="Search" hideLabel icon="search" value={q} onChangeText={setQ} placeholder="Name or email" autoCapitalize="none" autoCorrect={false} />
      <TextTabs style={!wide && styles.edgeToEdge}>
        {KEYS.map((k) => (
          <TextTab key={k} label={FILTERS[k].label} count={rows?.filter(FILTERS[k].keep).length} selected={filter === k} onPress={() => setFilter(k)} />
        ))}
      </TextTabs>
    </>
  );

  const top = (
    <View>
      <View style={[styles.summary, styles.edgeToEdge]}>
        <Text style={styles.count}>{rows ? `${shown.length} ${shown.length === 1 ? 'person' : 'people'}` : ''}</Text>
        {mayExport ? <ExportPayments onNote={setNote} /> : null}
      </View>
      <LiveRegion gap={0}>{note ? <Notice tone={note.tone} style={styles.note}>{note.text}</Notice> : null}</LiveRegion>
      {rows && failed ? <Banner icon="offline" text="Couldn't refresh. This list may be out of date." actionLabel="Retry" onAction={retry} style={styles.note} /> : null}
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
      style={memberList}
      ListHeaderComponent={<View style={styles.top}>{top}</View>}
      ListEmptyComponent={empty}
      renderItem={({ item }) => <MemberRow member={item} onPress={() => router.push(`/members/${item.uid}`)} />}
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
  edgeToEdge: { marginHorizontal: -space.lg, paddingHorizontal: space.lg },
  top: { paddingHorizontal: space.lg },
  summary: { minHeight: touch, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: hairline, borderBottomColor: color.line },
  note: { marginVertical: space.sm },
  count: { ...type.small, color: color.muted, fontVariant: ['tabular-nums'] },
});
