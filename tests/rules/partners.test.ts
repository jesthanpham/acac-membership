import { RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDocs, query, setDoc, where } from 'firebase/firestore';
import { makeEnv, memberUser } from './helpers';

// Relative imports (not '@/...') so this jest.mock applies to the data module's own `db` import.
jest.mock('../../src/firebase', () => ({
  get db() {
    return (global as any).__execDb;
  },
  functions: {},
}));
import { savePartner, setPartnerHidden } from '../../src/data/partners';

let env: RulesTestEnvironment;
beforeAll(async () => {
  env = await makeEnv();
});
afterAll(async () => {
  await env.cleanup();
});
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'users/owner1'), memberUser('owner1', { role: 'owner' }));
    await setDoc(doc(ctx.firestore(), 'users/alice'), memberUser('alice'));
  });
  (global as any).__execDb = env.authenticatedContext('owner1', { email: 'owner1@example.com' }).firestore();
});

const memberSees = async () => {
  const db = env.authenticatedContext('alice', { email: 'alice@example.com' }).firestore();
  const snap = await getDocs(query(collection(db, 'partners'), where('hidden', '==', false)));
  return snap.docs.map((d) => d.data().name as string).sort();
};

describe('partners data against the rules', () => {
  it('a partner an owner saves appears in the member query; hiding removes it', async () => {
    const id = await savePartner({ name: 'Cafe', discount: '10%', category: 'Food', address: null, url: 'cafe.ca' });
    await savePartner({ name: 'Gym', discount: '5%', category: 'Fitness', address: '1 Main', url: null });
    expect(await memberSees()).toEqual(['Cafe', 'Gym']);
    await setPartnerHidden(id, true);
    expect(await memberSees()).toEqual(['Gym']);
    await setPartnerHidden(id, false);
    expect(await memberSees()).toEqual(['Cafe', 'Gym']);
  });

  it('editing keeps hidden state', async () => {
    const id = await savePartner({ name: 'Cafe', discount: '10%', category: 'Food', address: null, url: null });
    await setPartnerHidden(id, true);
    await savePartner({ id, name: 'Cafe 2', discount: '10%', category: 'Food', address: null, url: null });
    expect(await memberSees()).toEqual([]);
  });
});
