import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { groupByCategory, setPartnerHidden, usePartnersState, type PartnerRow } from '@/data/partners';
import { OwnerOnly } from '@/exec/OwnerOnly';
import { PartnerForm } from '@/exec/PartnerForm';
import { saveErrorText } from '@/exec/saveError';
import { useSaving } from '@/exec/useSaving';
import { reportFailure } from '@/report/reportFailure';
import { Button } from '@/ui/form';
import { EmptyState, Flag, ListRow, LiveRegion, Notice, OfflineBanner, OfflineState, ScreenHeader, ScrollPage, SectionTitle, SkeletonRows, TwoColumn, useWide } from '@/ui/kit';
import { color, hairline, radius, space, type, width } from '@/ui/theme';

export default function ManagePartners() {
  return (
    <OwnerOnly job="editPartners" title="Manage partners">
      <Partners />
    </OwnerOnly>
  );
}

function Partners() {
  const router = useRouter();
  const wide = useWide();
  const { partners, loading, error, offline } = usePartnersState(true);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  /** Counts saved new partners, to give the add form a fresh start. */
  const [added, setAdded] = useState(0);
  const nextPosition = Math.max(0, ...partners.map((p) => Math.floor(p.sortOrder))) + 1;

  const addForm =
    wide || adding ? (
      <PartnerForm
        key={added}
        nextPosition={nextPosition}
        onDone={(name) => {
          setAdded((n) => n + 1);
          setAdding(false);
          setSaved(`Added ${name}.`);
        }}
        onCancel={wide ? undefined : () => setAdding(false)}
      />
    ) : null;

  const list = partners.length ? (
    <View>
      {groupByCategory(partners).map((g) => (
        <View key={g.category}>
          <SectionTitle>{g.category}</SectionTitle>
          {g.partners.map((p) =>
            editing === p.id ? (
              // The form takes the row's place, so it opens right where the exec tapped.
              <View key={p.id} style={styles.inline}>
                <PartnerForm
                  partner={p}
                  onDone={(name) => {
                    setEditing(null);
                    setSaved(`Saved ${name}.`);
                  }}
                  onCancel={() => setEditing(null)}
                />
              </View>
            ) : (
              <Row
                key={p.id}
                partner={p}
                onEdit={() => {
                  setSaved(null);
                  setAdding(false);
                  setEditing(p.id);
                }}
              />
            ),
          )}
        </View>
      ))}
    </View>
  ) : error ? (
    <EmptyState icon="offline" title="Couldn't load partners" hint="Check your connection. The list shows up as soon as you're back online." />
  ) : offline ? (
    <OfflineState />
  ) : loading ? (
    <SkeletonRows avatar={false} label="Loading partners" />
  ) : (
    <EmptyState icon="card" title="No partners yet" hint="Add the first one and members see it on their Partners page." />
  );

  const main = (
    <>
      {partners.length && (error || offline) ? <OfflineBanner /> : null}
      {list}
    </>
  );

  return (
    <ScrollPage max={wide ? width.wide : width.list}>
      <ScreenHeader
        title="Manage partners"
        back={{ label: 'Back to More', onPress: () => router.dismissTo('/more') }}
        right={
          wide || adding ? null : (
            <Button
              label="Add partner"
              compact
              onPress={() => {
                setSaved(null);
                setEditing(null);
                setAdding(true);
              }}
            />
          )
        }
      />
      <LiveRegion>{saved ? <Notice tone="success">{saved}</Notice> : null}</LiveRegion>
      {addForm ? <TwoColumn sideWidth={340} side={addForm} main={main} /> : main}
    </ScrollPage>
  );
}

function Row({ partner: p, onEdit }: { partner: PartnerRow; onEdit: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useSaving();
  const verb = p.hidden ? 'Show' : 'Hide';

  const toggle = () =>
    run('hide', async () => {
      setError(null);
      try {
        await setPartnerHidden(p.id, !p.hidden);
      } catch (e) {
        reportFailure('partnerHide', e);
        setError(saveErrorText(e, `Couldn't ${verb.toLowerCase()} it.`, true));
      }
    });

  return (
    <ListRow
      title={p.name}
      meta={p.discount}
      accessibilityLabel={`Edit ${p.name}`}
      onPress={onEdit}
      trailing={<Button label={verb} accessibilityLabel={`${verb} ${p.name}`} variant="secondary" compact busy={busy !== null} onPress={() => void toggle()} />}
    >
      {p.hidden ? <Flag>Hidden from members</Flag> : null}
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </ListRow>
  );
}

const styles = StyleSheet.create({
  inline: { backgroundColor: color.surface, borderWidth: hairline, borderColor: color.line, borderRadius: radius.md, padding: space.lg, paddingTop: space.xs, marginVertical: space.sm },
  error: { ...type.smallStrong, color: color.error },
});
