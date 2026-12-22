import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { approvePhoto, NAME_CHANGED, PHOTO_CHANGED } from '@/data/memberships';
import { rejectPhoto } from '@/data/photos';
import { Button } from '@/ui/form';
import { ConfirmSheet, Icon, Notice } from '@/ui/kit';
import { NoPhoto } from '@/ui/NoPhoto';
import { color, photo as photoSize, radius, space, type } from '@/ui/theme';
import { forgetPhoto, usePhotoUrl, type PhotoUrl } from '@/ui/usePhotoUrl';
import type { SectionProps } from './useMember';

export type ShownPhoto = PhotoUrl & { onBroken: () => void };

/** A stored photo that also counts as failed when the browser can't draw it, so nobody approves an empty square. */
export function useShownPhoto(path: string | null): ShownPhoto {
  const found = usePhotoUrl(path);
  const [broken, setBroken] = useState<string | null>(null);
  const failed = found.url !== null && found.url === broken;
  const onBroken = () => {
    if (path) forgetPhoto(path);
    setBroken(found.url);
  };
  return { phase: failed ? 'failed' : found.phase, url: failed ? null : found.url, onBroken };
}

const PHASE_TEXT = { loading: 'Loading photo…', none: 'No photo yet', failed: "Photo didn't load", ready: '' } as const;

export function PhotoTile({ label, photo, caption }: { label: string; photo: ShownPhoto; caption?: string }) {
  return (
    <View style={styles.tile}>
      <View style={styles.frame}>
        {photo.url ? (
          <Image source={{ uri: photo.url }} accessibilityLabel={label} style={styles.image} resizeMode="cover" onError={photo.onBroken} />
        ) : photo.phase === 'none' ? (
          <NoPhoto caption={PHASE_TEXT.none} />
        ) : (
          <>
            {photo.phase === 'failed' ? <Icon name="warning" size={28} tint={color.warning} /> : null}
            <Text style={styles.phase}>{PHASE_TEXT[photo.phase]}</Text>
          </>
        )}
      </View>
      {caption ? <Text style={styles.caption}>{caption}</Text> : null}
    </View>
  );
}

/** The approved photo and, when one is waiting, the new one beside it with Approve and Reject. */
export function MemberPhotos({
  uid, member, exec, busy, change, onNote, current, waiting, onRetry,
}: SectionProps & { current: ShownPhoto; waiting: ShownPhoto; onRetry: () => void }) {
  const [rejecting, setRejecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = member.pendingPhotoPath ?? null;
  const first = member.name.split(' ')[0];
  const known = {
    [PHOTO_CHANGED]: `${first} just sent a different photo. Check this one instead.`,
    [NAME_CHANGED]: 'Nothing was saved: they just changed their name. Check that this is them, then approve the photo again.',
  };

  if (!pending) {
    return (
      <View style={styles.single}>
        <PhotoTile label={`Photo of ${member.name}`} photo={current} />
        {current.phase === 'failed' ? <Button label="Load photo again" variant="secondary" onPress={onRetry} /> : null}
      </View>
    );
  }

  const approve = async () => {
    onNote(null);
    const res = await change({
      key: 'approve',
      write: () => approvePhoto(uid, pending, member.name),
      done: (now) => now.member?.photoPath === pending && !now.member.pendingPhotoPath,
      failed: "Couldn't approve the photo.",
      known,
    });
    if (res) onNote(res.ok ? { tone: 'success', text: 'Photo approved. It is on their card now.' } : { tone: res.outdated ? 'warn' : 'error', text: res.text });
  };

  const reject = async () => {
    onNote(null);
    setError(null);
    const res = await change({
      key: 'reject',
      write: () => rejectPhoto(uid, pending),
      done: (now) => !!now.member && !now.member.pendingPhotoPath,
      failed: "Couldn't reject the photo.",
      known,
    });
    if (!res) return;
    if (!res.ok && !res.outdated) return setError(res.text);
    setRejecting(false);
    onNote(res.ok ? { tone: 'success', text: `Photo rejected. Ask ${first} to send a new one.` } : { tone: 'warn', text: res.text });
  };

  return (
    <View style={styles.section}>
      <View style={styles.pair}>
        <PhotoTile label={`Current photo of ${member.name}`} photo={current} caption="On their card" />
        <PhotoTile label={`New photo of ${member.name}`} photo={waiting} caption="New photo" />
      </View>
      {exec.uid === uid ? (
        <Notice>{"You can't approve your own photo. Ask another exec."}</Notice>
      ) : (
        <>
          {waiting.phase === 'failed' ? (
            <>
              <Notice tone="warn">{"The new photo didn't load, so it can't be approved yet."}</Notice>
              <Button label="Load photo again" variant="secondary" onPress={onRetry} />
            </>
          ) : null}
          <View style={styles.pair}>
            <Button label="Reject photo" variant="secondary" disabled={busy !== null} onPress={() => { setError(null); setRejecting(true); }} style={styles.half} />
            <Button label="Approve photo" busy={busy === 'approve'} disabled={busy !== null || waiting.phase !== 'ready'} onPress={() => void approve()} style={styles.half} />
          </View>
        </>
      )}
      <ConfirmSheet
        visible={rejecting}
        title="Reject this photo?"
        body={`The new photo is deleted and ${first} has to send another one. ${member.photoPath ? 'The photo on their card stays.' : 'Their card has no photo until then.'}`}
        confirmLabel="Reject photo"
        destructive
        busy={busy === 'reject'}
        error={error}
        onConfirm={() => void reject()}
        onCancel={() => setRejecting(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.md },
  single: { width: '100%', maxWidth: 240, gap: space.md },
  pair: { flexDirection: 'row', gap: space.md },
  half: { flex: 1 },
  tile: { flex: 1, gap: space.xs },
  frame: { width: '100%', aspectRatio: photoSize.ratio, borderRadius: radius.photo, overflow: 'hidden', backgroundColor: color.photo, alignItems: 'center', justifyContent: 'center', gap: space.xs },
  image: { width: '100%', height: '100%' },
  phase: { ...type.small, color: color.ink, textAlign: 'center' },
  caption: { ...type.smallStrong, color: color.ink, textAlign: 'center' },
});
