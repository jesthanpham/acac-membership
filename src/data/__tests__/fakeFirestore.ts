/**
 * An in-memory Firestore with the parts src/data uses, so tests can check what ends up stored. Use it as
 *   jest.mock('firebase/firestore', () => jest.requireActual('./fakeFirestore').firestore);
 * Transactions refuse a read after a write and write all or nothing, as the real ones do.
 */
type Data = Record<string, any>;
type Ref = { path: string; id: string };
type Clause = (docs: [string, Data][]) => [string, Data][];
type Query = { path: string; clauses: Clause[] };
type Listener = { path: string; next: (snap: any) => void; error: (e: Error) => void; active: boolean };

export const NOW = new Date('2026-10-15T16:00:00Z');
export const timestamp = (iso: string | Date) => ({ toDate: () => new Date(iso) });

export const store = new Map<string, Data>();
export const listeners: Listener[] = [];
export const transactions = { writes: [] as number[], fail: [] as (Error | 'hang' | null)[], failSave: [] as Error[] };
let nextId = 0;

export function resetFake(docs: Record<string, Data> = {}) {
  store.clear();
  listeners.length = 0;
  transactions.writes = [];
  transactions.fail = [];
  transactions.failSave = [];
  for (const [path, data] of Object.entries(docs)) store.set(path, data);
}
export const active = (path: string) => listeners.filter((l) => l.active && l.path === path);

const idOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const refOf = (path: string): Ref => ({ path, id: idOf(path) });
const docSnap = (path: string) => {
  const data = store.get(path);
  return { id: idOf(path), ref: refOf(path), exists: () => data !== undefined, data: () => data, metadata: { fromCache: false, hasPendingWrites: false } };
};
const field = (path: string, d: Data, f: string) => (f === '__name__' ? idOf(path) : d[f]);

function runQuery(q: Query) {
  const inCollection = [...store].filter(([p]) => p.startsWith(`${q.path}/`) && !p.slice(q.path.length + 1).includes('/'));
  const docs = q.clauses.reduce((rows, clause) => clause(rows), inCollection).map(([p]) => docSnap(p));
  return { docs, empty: docs.length === 0, size: docs.length };
}

const resolve = (data: Data) => Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v === 'SERVER_TIME' ? timestamp(NOW) : v]));

async function runTransaction(_db: unknown, fn: (tx: unknown) => Promise<unknown>) {
  const failure = transactions.fail.shift();
  if (failure === 'hang') return new Promise(() => {});
  if (failure) throw failure;
  const writes: (() => void)[] = [];
  const result = await fn({
    get: async (ref: Ref) => {
      if (writes.length) throw new Error('reads must come before writes');
      return docSnap(ref.path);
    },
    set: (ref: Ref, data: Data) => writes.push(() => store.set(ref.path, resolve(data))),
    update: (ref: Ref, data: Data) => {
      if (!store.has(ref.path)) throw Object.assign(new Error('not found'), { code: 'not-found' });
      writes.push(() => store.set(ref.path, { ...store.get(ref.path), ...resolve(data) }));
    },
    delete: (ref: Ref) => writes.push(() => store.delete(ref.path)),
  });
  const refused = transactions.failSave.shift(); // the reads worked, the save did not
  if (refused) throw refused;
  writes.forEach((w) => w());
  transactions.writes.push(writes.length);
  return result;
}

export const firestore = {
  collection: (_db: unknown, ...p: string[]): Query => ({ path: p.join('/'), clauses: [] }),
  doc: (parent: Query | object, ...p: string[]) => refOf(p.length ? p.join('/') : `${(parent as Query).path}/new${++nextId}`),
  documentId: () => '__name__',
  query: (q: Query, ...clauses: Clause[]): Query => ({ path: q.path, clauses: [...q.clauses, ...clauses] }),
  where: (f: string, op: string, v: any): Clause => (docs) =>
    docs.filter(([p, d]) => {
      const x = field(p, d, f);
      if (x === undefined) return false;
      if (op === '==') return x === v;
      if (op === '!=') return x !== v && x !== null;
      if (op === 'in' && v.length <= 30) return v.includes(x);
      throw new Error(`unsupported filter ${op}`);
    }),
  orderBy: (f: string): Clause => (docs) =>
    docs.filter(([p, d]) => field(p, d, f) !== undefined).sort(([p, a], [q, b]) => (field(p, a, f) < field(q, b, f) ? -1 : 1)),
  // Only used with orderBy('year').
  startAfter: (v: string): Clause => (docs) => docs.filter(([, d]) => d.year > v),
  limit: (n: number): Clause => (docs) => docs.slice(0, n),
  getDoc: async (ref: Ref) => docSnap(ref.path),
  getDocFromServer: async (ref: Ref) => docSnap(ref.path),
  getDocsFromServer: async (q: Query) => runQuery(q),
  serverTimestamp: () => 'SERVER_TIME',
  runTransaction,
  /** With or without the options argument. */
  onSnapshot: (target: { path: string }, ...args: any[]) => {
    const [next, error] = args.slice(-2) as [Listener['next'], Listener['error']];
    const l: Listener = { path: target.path, next, error, active: true };
    listeners.push(l);
    return () => {
      l.active = false;
    };
  },
};
