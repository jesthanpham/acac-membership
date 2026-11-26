import { renderHook } from '@testing-library/react-native';
import { addDoc, onSnapshot, query, updateDoc, where } from 'firebase/firestore';
import { groupByCategory, normalizeUrl, savePartner, setPartnerHidden, usePartnersState } from '../partners';

jest.mock('../../firebase', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
  addDoc: jest.fn(async () => ({ id: 'new1' })),
  updateDoc: jest.fn(async () => {}),
  collection: jest.fn((_d, n) => ({ n })),
  doc: jest.fn((_d, n, id) => ({ n, id })),
  onSnapshot: jest.fn(),
  query: jest.fn(),
  where: jest.fn(),
}));

const row = (id: string, name: string, category: string, sortOrder = 0) =>
  ({ id, name, category, sortOrder, discount: 'd', address: null, url: null, hidden: false });

beforeEach(() => jest.clearAllMocks());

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
  expect(addDoc).not.toHaveBeenCalled();
});

test('new partner defaults sortOrder 0, hidden false, trims, empties to null', async () => {
  const id = await savePartner({ name: ' Cafe ', discount: ' 10% ', category: ' Food ', address: '  ', url: 'cafe.ca' });
  expect(id).toBe('new1');
  expect((addDoc as jest.Mock).mock.calls[0][1]).toEqual({
    name: 'Cafe', discount: '10%', category: 'Food', address: null, url: 'https://cafe.ca', sortOrder: 0, hidden: false,
  });
});

test('with an id it updates and keeps sortOrder/hidden unless given', async () => {
  const id = await savePartner({ id: 'p1', name: 'Cafe', discount: '5%', category: 'Food', address: '1 Main', url: null });
  expect(id).toBe('p1');
  expect((updateDoc as jest.Mock).mock.calls[0][1]).toEqual({ name: 'Cafe', discount: '5%', category: 'Food', address: '1 Main', url: null });
  await savePartner({ id: 'p1', name: 'Cafe', discount: '5%', category: 'Food', address: null, url: null, sortOrder: 3 });
  expect((updateDoc as jest.Mock).mock.calls[1][1]).toMatchObject({ sortOrder: 3 });
});

test('setPartnerHidden updates the flag', async () => {
  await setPartnerHidden('p1', true);
  expect(updateDoc).toHaveBeenCalledWith({ n: 'partners', id: 'p1' }, { hidden: true });
});

test('usePartnersState(false) filters hidden in the query; true does not', async () => {
  (onSnapshot as jest.Mock).mockReturnValue(() => {});
  await renderHook(() => usePartnersState(false));
  expect(where).toHaveBeenCalledWith('hidden', '==', false);
  expect(query).toHaveBeenCalledTimes(1);
  expect((query as jest.Mock).mock.calls[0]).toHaveLength(2);
  jest.clearAllMocks();
  (onSnapshot as jest.Mock).mockReturnValue(() => {});
  await renderHook(() => usePartnersState(true));
  expect(where).not.toHaveBeenCalled();
});
