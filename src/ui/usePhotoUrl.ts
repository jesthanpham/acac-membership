import { useEffect, useState } from 'react';
import { photoObjectUrl } from '@/data/photos';

/** `none`: there is no photo. `loading`: it is on its way. `failed`: there is a photo but it can't be read. */
export type PhotoUrl = { phase: 'none' | 'loading' | 'ready' | 'failed'; url: string | null };

/** Reads a stored photo and frees it on unmount or when the path changes, which also starts over at "loading". */
export function usePhotoUrl(path: string | null | undefined): PhotoUrl {
  const [state, setState] = useState<{ path: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!path) return;
    let live = true;
    let mine: string | null = null;
    photoObjectUrl(path).then(
      (url) => {
        if (!live) return URL.revokeObjectURL(url);
        mine = url;
        setState({ path, url });
      },
      () => live && setState({ path, url: null }),
    );
    return () => {
      live = false;
      if (mine) URL.revokeObjectURL(mine);
      setState(null);
    };
  }, [path]);
  if (!path) return { phase: 'none', url: null };
  if (state?.path !== path) return { phase: 'loading', url: null };
  return { phase: state.url ? 'ready' : 'failed', url: state.url };
}
