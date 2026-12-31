import { useEffect, useState } from 'react';
import { photoObjectUrl } from '@/data/photos';
import { reportFailure } from '@/report/reportFailure';

/** `none`: there is no photo. `loading`: it is on its way. `failed`: there is a photo but it can't be read. */
export type PhotoUrl = { phase: 'none' | 'loading' | 'ready' | 'failed'; url: string | null };

/** How long a photo nobody shows is kept, for a list scrolled back or a page reopened. */
export const KEEP_MS = 30_000;
/** Past this many, unused photos go early, oldest first. */
export const MAX_KEPT = 60;

type Entry = { url: string | null; loading: Promise<string>; refs: number; timer?: ReturnType<typeof setTimeout> };
/** Downloaded photos by storage path, the least recently used first. */
const kept = new Map<string, Entry>();

/** Makes the next reader download the photo again. Whoever shows it now keeps it. */
export function forgetPhoto(path: string): void {
  kept.delete(path);
}

function free(path: string, entry: Entry) {
  clearTimeout(entry.timer);
  if (kept.get(path) === entry) kept.delete(path);
  entry.loading.then((url) => URL.revokeObjectURL(url), () => {});
}

function hold(path: string): Entry {
  let entry = kept.get(path);
  if (!entry) {
    const fresh: Entry = { url: null, loading: photoObjectUrl(path), refs: 0 };
    fresh.loading.then(
      (url) => (fresh.url = url),
      (e) => {
        reportFailure('memberPhoto', e);
        if (kept.get(path) === fresh) kept.delete(path); // so the next reader tries again
      },
    );
    entry = fresh;
  }
  clearTimeout(entry.timer);
  entry.refs++;
  kept.delete(path);
  kept.set(path, entry);
  for (const [p, e] of [...kept]) {
    if (kept.size <= MAX_KEPT) break;
    if (e.refs === 0) free(p, e);
  }
  return entry;
}

function release(path: string, entry: Entry) {
  entry.refs--;
  if (entry.refs === 0) entry.timer = setTimeout(() => free(path, entry), KEEP_MS);
}

/** Reads a stored photo, or shows the copy already downloaded. A new path starts over at "loading". */
export function usePhotoUrl(path: string | null | undefined): PhotoUrl {
  const [state, setState] = useState<{ path: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!path) return;
    let live = true;
    const entry = hold(path);
    entry.loading.then(
      (url) => live && setState({ path, url }),
      () => live && setState({ path, url: null }),
    );
    return () => {
      live = false;
      release(path, entry);
      setState(null);
    };
  }, [path]);
  if (!path) return { phase: 'none', url: null };
  // Before the effect has run, a photo already in hand shows at once instead of blinking.
  const url = state?.path === path ? state.url : (kept.get(path)?.url ?? null);
  if (url) return { phase: 'ready', url };
  return { phase: state?.path === path ? 'failed' : 'loading', url: null };
}

/** For tests. */
export function resetPhotos(): void {
  kept.forEach((e) => clearTimeout(e.timer));
  kept.clear();
}
