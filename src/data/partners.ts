import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from '../firebase';
import type { PartnerDoc } from '../types';
import { keepListening } from './keepListening';
import { saveNow } from './saving';

export type PartnerRow = PartnerDoc & { id: string };
export type PartnerInput = Omit<PartnerDoc, 'sortOrder' | 'hidden'> & { id?: string; sortOrder?: number; hidden?: boolean };

export function sortPartners(rows: PartnerRow[]): PartnerRow[] {
  return [...rows].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}

/** Groups by category (categories alphabetical); partners inside each keep sortOrder, then name. */
export function groupByCategory(rows: PartnerRow[]): { category: string; partners: PartnerRow[] }[] {
  const map = new Map<string, PartnerRow[]>();
  for (const p of sortPartners(rows)) map.set(p.category, [...(map.get(p.category) ?? []), p]);
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([category, partners]) => ({ category, partners }));
}

/** Only http(s) links are kept; a bare "example.com" gets https:// in front. Empty becomes null. */
export function normalizeUrl(raw: string | null | undefined): string | null {
  const s = (raw ?? '').trim();
  if (!s) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[^/]+:\d+(\/|$)/.test(s) ? s : `https://${s}`;
  let u: URL;
  try {
    u = new URL(withScheme);
  } catch {
    throw new Error('Enter a valid web address, like example.com.');
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('The link must start with http:// or https://.');
  return withScheme;
}

/** Create (no id) or update (id) a partner; returns the document id. */
export async function savePartner(p: PartnerInput): Promise<string> {
  const name = p.name.trim();
  const discount = p.discount.trim();
  const category = p.category.trim();
  if (!name) throw new Error('Enter the partner name.');
  if (!discount) throw new Error('Enter the discount.');
  if (!category) throw new Error('Enter a category.');
  const data = {
    name,
    discount,
    category,
    address: p.address?.trim() || null,
    url: normalizeUrl(p.url),
    sortOrder: p.sortOrder ?? 0,
    hidden: p.hidden ?? false,
  };
  if (p.id) {
    // On edit, leave fields the caller did not pass alone.
    const { sortOrder, hidden, ...rest } = data;
    const changes = {
      ...rest,
      ...(p.sortOrder !== undefined ? { sortOrder } : {}),
      ...(p.hidden !== undefined ? { hidden } : {}),
    };
    const existing = doc(db, 'partners', p.id);
    await saveNow((tx) => void tx.update(existing, changes));
    return p.id;
  }
  const ref = doc(collection(db, 'partners'));
  await saveNow((tx) => void tx.set(ref, data));
  return ref.id;
}

export async function setPartnerHidden(id: string, hidden: boolean): Promise<void> {
  await saveNow((tx) => void tx.update(doc(db, 'partners', id), { hidden }));
}

/**
 * Live partners, sorted by sortOrder then name. Members pass false and the query itself filters hidden ones
 * (the rules only allow reading visible partners, so an unfiltered query would be denied).
 */
export function usePartnersState(includeHidden: boolean): { partners: PartnerRow[]; loading: boolean; error: boolean } {
  const [partners, setPartners] = useState<PartnerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => {
    const col = collection(db, 'partners');
    return keepListening((ok, fail) =>
      onSnapshot(
        includeHidden ? query(col) : query(col, where('hidden', '==', false)),
        (snap) => {
          // An empty list straight from the cache means "not loaded yet", not "no partners".
          if (snap.empty && snap.metadata.fromCache) return;
          ok();
          setPartners(sortPartners(snap.docs.map((d) => ({ ...(d.data() as PartnerDoc), id: d.id }))));
          setError(false);
          setLoading(false);
        },
        (e) => {
          console.warn('partners listener failed', e);
          setError(true);
          setLoading(false);
          fail();
        },
      ),
    );
  }, [includeHidden]);
  return { partners, loading, error };
}
