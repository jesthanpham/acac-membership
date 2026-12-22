import { act, renderHook } from '@testing-library/react-native';
import { groupByCategory, normalizeUrl, savePartner, setPartnerHidden, usePartnersState } from '../partners';
import { active, resetFake, store } from './fakeFirestore';

jest.mock('../../firebase', () => ({ db: {} }));
jest.mock('firebase/firestore', () => jest.requireActual('./fakeFirestore').firestore);

const row = (id: string, name: string, category: string, sortOrder = 0) =>
  ({ id, name, category, sortOrder, discount: 'd', address: null, url: null, hidden: false });

beforeEach(() => resetFake());

test('groups by category alphabetically, sorted by sortOrder then name', () => {
  const g = groupByCategory([row('1', 'Zed', 'Food'), row('2', 'Amy', 'Food', 1), row('3', 'Bob', 'Books'), row('4', 'Al', 'Food')]);
  expect(g.map((x) => x.category)).toEqual(['Books', 'Food']);
  expect(g[1].partners.map((p) => p.name)).toEqual(['Al', 'Zed', 'Amy']);
});

test('normalizeUrl', () => {
  expect(normalizeUrl('  ')).toBeNull();
  expect(normalizeUrl('example.com')).toBe('https://example.com');
  expect(normalizeUrl('localhost:3000')).toBe('https://localhost:3000');
  expect(normalizeUrl('http://a.ca/x')).toBe('http://a.ca/x');
  expect(() => normalizeUrl('javascript:alert(1)')).toThrow(/http/);
  expect(() => normalizeUrl('ftp://a.ca')).toThrow(/http/);
});

test('savePartner validates required fields', async () => {
  const base = { name: 'A', discount: '10%', category: 'Food', address: null, url: null };
  await expect(savePartner({ ...base, name: ' ' })).rejects.toThrow('Enter the partner name.');
  await expect(savePartner({ ...base, discount: '' })).rejects.toThrow('Enter the discount.');
  await expect(savePartner({ ...base, category: '' })).rejects.toThrow('Enter a category.');
  expect(store.size).toBe(0);
});

test('new partner defaults sortOrder 0, hidden false, trims, empties to null', async () => {
  const id = await savePartner({ name: ' Cafe ', discount: ' 10% ', category: ' Food ', address: '  ', url: 'cafe.ca' });
  expect(store.get(`partners/${id}`)).toEqual({
    name: 'Cafe', discount: '10%', category: 'Food', address: null, url: 'https://cafe.ca', sortOrder: 0, hidden: false,
  });
});

test('an edit keeps sortOrder and hidden unless given', async () => {
  resetFake({ 'partners/p1': { ...row('p1', 'Old', 'Food', 7), hidden: true } });
  const edit = { id: 'p1', name: 'Cafe', discount: '5%', category: 'Food', address: '1 Main', url: null };
  expect(await savePartner(edit)).toBe('p1');
  expect(store.get('partners/p1')).toMatchObject({ name: 'Cafe', address: '1 Main', sortOrder: 7, hidden: true });
  await savePartner({ ...edit, sortOrder: 3 });
  expect(store.get('partners/p1')).toMatchObject({ sortOrder: 3, hidden: true });
  await setPartnerHidden('p1', false);
  expect(store.get('partners/p1')).toMatchObject({ name: 'Cafe', hidden: false });
});

test('the live list is sorted, keeps its rows on an error and recovers', async () => {
  jest.useFakeTimers();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  const push = (...rows: ReturnType<typeof row>[]) =>
    act(async () => active('partners')[0].next({ docs: rows.map((r) => ({ id: r.id, data: () => r })) }));
  const { result } = await renderHook(() => usePartnersState(false));
  expect(result.current.loading).toBe(true);
  await push(row('1', 'Zed', 'Food'), row('2', 'Amy', 'Food'));
  expect(result.current.partners.map((p) => p.name)).toEqual(['Amy', 'Zed']);
  await act(async () => active('partners')[0].error(new Error('unavailable')));
  expect(result.current).toMatchObject({ error: true, loading: false });
  expect(result.current.partners).toHaveLength(2);
  await act(async () => void jest.advanceTimersByTime(1000));
  await push(row('1', 'Zed', 'Food'));
  expect(result.current).toMatchObject({ error: false, partners: [{ name: 'Zed' }] });
  jest.useRealTimers();
});
