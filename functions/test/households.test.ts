import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore, type DocumentData } from 'firebase-admin/firestore';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { deleteEmptyHousehold, findEmptyHouseholds, isEmptyHousehold } from '../src/households';

// Without the emulator, this would run against a real project.
if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Run with "npm run test:functions"');

const app = initializeApp({ projectId: 'demo-fling' });
const db = getFirestore(app);

afterAll(() => deleteApp(app));

async function createHousehold(id: string, data: DocumentData) {
  await db.doc(`households/${id}`).set({ name: id, ...data });
  await db.doc(`households/${id}/people/p1`).set({ displayName: 'Lia' });
  await db.doc(`households/${id}/shoppingItems/i1`).set({ ingredientId: 'milk' });
  await db.doc(`households/${id}/shoppingItems/i1/nested/n1`).set({ note: 'x' });
}

async function remaining(id: string): Promise<string[]> {
  const paths = ['', '/people/p1', '/shoppingItems/i1', '/shoppingItems/i1/nested/n1'];
  const docs = await db.getAll(...paths.map((path) => db.doc(`households/${id}${path}`)));
  return docs.filter((doc) => doc.exists).map((doc) => doc.ref.path);
}

beforeEach(async () => {
  await db.recursiveDelete(db.collection('households'));
  await createHousehold('left', { memberUids: [], deletedAt: new Date() });
  await createHousehold('used', { memberUids: ['garrit'] });
  await createHousehold('legacy', {});
});

describe('Households without members', () => {
  it('are recognized, unlike those of the old app', async () => {
    const isEmpty = async (id: string) => isEmptyHousehold(await db.doc(`households/${id}`).get());
    expect(await isEmpty('left')).toBe(true);
    expect(await isEmpty('used')).toBe(false);
    expect(await isEmpty('legacy')).toBe(false);
    expect(await isEmpty('missing')).toBe(false);
    expect(await findEmptyHouseholds(db)).toEqual(['left']);
  });

  it('are deleted with everything in them, the others stay', async () => {
    expect(await deleteEmptyHousehold(db, 'left')).toBe(true);
    expect(await deleteEmptyHousehold(db, 'used')).toBe(false);
    expect(await deleteEmptyHousehold(db, 'legacy')).toBe(false);
    expect(await remaining('left')).toEqual([]);
    expect(await remaining('used')).toHaveLength(4);
    expect(await remaining('legacy')).toHaveLength(4);
  });

  it('are deleted completely if an earlier attempt was interrupted', async () => {
    await db.doc('households/left').delete();
    expect(await deleteEmptyHousehold(db, 'left')).toBe(true);
    expect(await remaining('left')).toEqual([]);
  });
});
