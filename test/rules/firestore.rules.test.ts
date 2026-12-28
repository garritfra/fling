import fs from 'node:fs';
import path from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  Timestamp,
  arrayRemove,
  arrayUnion,
  collection,
  collectionGroup,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

let env: RulesTestEnvironment;

const inHours = (h: number) => Timestamp.fromMillis(Date.now() + h * 3600_000);

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-fling',
    firestore: { rules: fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf8') },
  });
});

afterAll(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'households/h1'), {
      name: 'Garrit & Lia',
      memberUids: ['garrit'],
      activeModules: ['shopping'],
      createdAt: Timestamp.now(),
    });
    await setDoc(doc(db, 'households/h1/shoppingItems/i1'), { ingredientId: 'milk' });
    await setDoc(doc(db, 'invites/VALID1'), { householdId: 'h1', createdBy: 'garrit', expiresAt: inHours(4) });
    await setDoc(doc(db, 'invites/OLD111'), { householdId: 'h1', createdBy: 'garrit', expiresAt: inHours(-1) });
    await setDoc(doc(db, 'invites/USED11'), {
      householdId: 'h1',
      createdBy: 'garrit',
      expiresAt: inHours(4),
      usedAt: Timestamp.now(),
    });
  });
});

const as = (uid: string) => env.authenticatedContext(uid).firestore();

function join(uid: string, code: string, hid = 'h1') {
  const db = as(uid);
  const batch = writeBatch(db);
  batch.update(doc(db, `households/${hid}`), { memberUids: arrayUnion(uid), inviteCode: code });
  batch.update(doc(db, `invites/${code}`), { usedAt: Timestamp.now() });
  return batch.commit();
}

describe('Household', () => {
  it('members read and write everything under the household', async () => {
    await assertSucceeds(getDoc(doc(as('garrit'), 'households/h1/shoppingItems/i1')));
    await assertSucceeds(setDoc(doc(as('garrit'), 'households/h1/shoppingItems/i2'), { ingredientId: 'x' }));
    await assertSucceeds(setDoc(doc(as('garrit'), 'households/h1/checklistItems/c1'), { checklistId: 'todo', text: 'x' }));
  });

  it('only members can read and write its savings', async () => {
    for (const name of ['savingsAccounts', 'savingsGoals', 'savingsEntries']) {
      const path = `households/h1/${name}/s1`;
      await assertSucceeds(setDoc(doc(as('garrit'), path), { name: 'x' }));
      await assertSucceeds(getDoc(doc(as('garrit'), path)));
      await assertFails(getDoc(doc(as('mallory'), path)));
      await assertFails(getDocs(collection(as('mallory'), `households/h1/${name}`)));
      await assertFails(setDoc(doc(as('mallory'), path), { name: 'y' }));
    }
  });

  it('non-members have no access', async () => {
    await assertFails(getDoc(doc(as('mallory'), 'households/h1')));
    await assertFails(getDoc(doc(as('mallory'), 'households/h1/shoppingItems/i1')));
    await assertFails(setDoc(doc(as('mallory'), 'households/h1/shoppingItems/i2'), { ingredientId: 'x' }));
    await assertFails(setDoc(doc(as('mallory'), 'households/h1/checklistItems/c1'), { checklistId: 'todo', text: 'x' }));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'households/h1')));
  });

  it('own households can be queried with array-contains', async () => {
    const db = as('garrit');
    await assertSucceeds(getDocs(query(collection(db, 'households'), where('memberUids', 'array-contains', 'garrit'))));
    await assertFails(getDocs(collection(db, 'households')));
  });

  it('a new household only with oneself as a member', async () => {
    const base = { name: 'New', activeModules: ['shopping'], createdAt: Timestamp.now() };
    await assertSucceeds(setDoc(doc(as('lia'), 'households/h2'), { ...base, memberUids: ['lia'] }));
    await assertFails(setDoc(doc(as('lia'), 'households/h3'), { ...base, memberUids: ['lia', 'garrit'] }));
  });

  it('members can rename and leave, but not add anyone without an invitation', async () => {
    const db = as('garrit');
    await assertSucceeds(updateDoc(doc(db, 'households/h1'), { name: 'Home' }));
    await assertFails(updateDoc(doc(db, 'households/h1'), { memberUids: arrayUnion('mallory') }));
    await assertSucceeds(updateDoc(doc(db, 'households/h1'), { memberUids: arrayRemove('garrit'), deletedAt: Timestamp.now() }));
  });
});

describe('Managing members', () => {
  const setup = (data: object) =>
    env.withSecurityRulesDisabled((ctx) => updateDoc(doc(ctx.firestore(), 'households/h1'), data));
  const update = (uid: string, data: object) => updateDoc(doc(as(uid), 'households/h1'), data);
  const remove = (uid: string) => ({ memberUids: arrayRemove(uid), adminUids: arrayRemove(uid) });

  beforeEach(() => setup({ memberUids: ['garrit', 'lia', 'tom'], adminUids: ['garrit'] }));

  it('admins remove members, who lose access right away', async () => {
    await assertSucceeds(getDoc(doc(as('tom'), 'households/h1/shoppingItems/i1')));
    await assertSucceeds(update('garrit', remove('tom')));
    await assertFails(getDoc(doc(as('tom'), 'households/h1/shoppingItems/i1')));
  });

  it('other members cannot remove anyone or appoint admins', async () => {
    await assertFails(update('lia', remove('tom')));
    await assertFails(update('lia', remove('garrit')));
    await assertFails(update('lia', { adminUids: arrayUnion('lia') }));
    await assertFails(update('lia', { adminUids: ['lia'] }));
    await assertFails(update('lia', { ...remove('lia'), adminUids: [] }));
  });

  it('members cannot get around this by reordering or deleting', async () => {
    await setup({ adminUids: [] });
    await assertFails(update('lia', { memberUids: ['lia', 'garrit', 'tom'] }));
    await assertFails(update('lia', { memberUids: ['tom', 'garrit'] }));
    await assertFails(update('lia', { deletedAt: Timestamp.now() }));
    await assertFails(update('lia', { ...remove('lia'), deletedAt: Timestamp.now() }));
    await env.withSecurityRulesDisabled((ctx) =>
      setDoc(doc(ctx.firestore(), 'invites/VALID1'), { householdId: 'h1', createdBy: 'garrit', expiresAt: inHours(4) }),
    );
    const db = as('mallory');
    const batch = writeBatch(db);
    batch.update(doc(db, 'households/h1'), { memberUids: ['mallory', 'garrit', 'lia', 'tom'], inviteCode: 'VALID1' });
    batch.update(doc(db, 'invites/VALID1'), { usedAt: Timestamp.now() });
    await assertFails(batch.commit());
  });

  it('removing also takes away admin rights, and works on one person at a time', async () => {
    await setup({ adminUids: ['garrit', 'tom'] });
    await assertFails(update('garrit', { memberUids: arrayRemove('tom') }));
    await assertFails(update('garrit', { memberUids: arrayRemove('lia', 'tom'), adminUids: arrayRemove('tom') }));
    await assertSucceeds(update('garrit', remove('tom')));
  });

  it('admins appoint and dismiss admins, but only members, and one remains', async () => {
    await assertFails(update('garrit', { adminUids: arrayUnion('mallory') }));
    await assertFails(update('garrit', { adminUids: arrayRemove('garrit') }));
    await assertSucceeds(update('garrit', { adminUids: arrayUnion('garrit', 'lia') }));
    await assertSucceeds(update('lia', { adminUids: arrayRemove('garrit') }));
    await assertFails(update('garrit', remove('tom')));
  });

  it('without stored admins the longest-standing member is admin', async () => {
    await setup({ adminUids: deleteField() });
    await assertFails(update('lia', remove('tom')));
    await assertSucceeds(update('garrit', { adminUids: arrayUnion('garrit', 'lia') }));
    await assertSucceeds(update('lia', remove('tom')));
  });

  it('when the last admin leaves, the next member takes over, also from the app without admins', async () => {
    await assertSucceeds(update('garrit', { memberUids: arrayRemove('garrit') }));
    await assertFails(update('tom', remove('lia')));
    await assertSucceeds(update('lia', { adminUids: arrayUnion('lia', 'tom') }));
    await assertSucceeds(update('lia', remove('lia')));
    await assertSucceeds(update('tom', { ...remove('tom'), deletedAt: Timestamp.now() }));
  });

  it('members of a household without stored admins can leave', async () => {
    await setup({ adminUids: deleteField() });
    await assertSucceeds(update('lia', remove('lia')));
  });

  it('removed members cannot come back with a code they created', async () => {
    await assertSucceeds(
      setDoc(doc(as('tom'), 'invites/TOM111'), { householdId: 'h1', createdBy: 'tom', expiresAt: inHours(4) }),
    );
    await assertSucceeds(update('garrit', remove('tom')));
    await assertFails(join('tom', 'TOM111'));
    await assertSucceeds(join('tom', 'VALID1'));
    await assertFails(update('tom', remove('lia')));
  });

  it('nobody gets back into a household that everyone has left', async () => {
    await setup({ memberUids: ['garrit'], adminUids: ['garrit'] });
    await assertSucceeds(update('garrit', { ...remove('garrit'), deletedAt: Timestamp.now() }));
    await assertFails(join('garrit', 'VALID1'));
    await assertFails(join('lia', 'VALID1'));
    await assertFails(update('garrit', { memberUids: ['garrit'] }));
  });

  it('a new household starts with its creator as the only admin', async () => {
    const base = { name: 'New', activeModules: [], createdAt: Timestamp.now(), memberUids: ['lia'] };
    await assertSucceeds(setDoc(doc(as('lia'), 'households/h2'), { ...base, adminUids: ['lia'] }));
    await assertFails(setDoc(doc(as('lia'), 'households/h3'), { ...base, adminUids: ['mallory'] }));
  });
});

describe('Deleting an account', () => {
  it('the only member leaves together with their person and marks the household as deleted', async () => {
    const db = as('garrit');
    await setDoc(doc(db, 'households/h1/people/p1'), { displayName: 'Garrit', uid: 'garrit' });
    const batch = writeBatch(db);
    batch.delete(doc(db, 'households/h1/people/p1'));
    batch.update(doc(db, 'households/h1'), {
      memberUids: arrayRemove('garrit'),
      adminUids: arrayRemove('garrit'),
      deletedAt: Timestamp.now(),
    });
    await assertSucceeds(batch.commit());
  });

  it('up to version 1.4, the only member deletes the household with its content', async () => {
    const db = as('garrit');
    await assertSucceeds(deleteDoc(doc(db, 'households/h1/shoppingItems/i1')));
    await setDoc(doc(db, 'households/h1/people/p1'), { displayName: 'Garrit', uid: 'garrit' });
    const batch = writeBatch(db);
    batch.delete(doc(db, 'households/h1/people/p1'));
    batch.delete(doc(db, 'households/h1'));
    await assertSucceeds(batch.commit());
  });

  it('a shared household cannot be deleted, only left together with the own person', async () => {
    await join('lia', 'VALID1');
    const db = as('lia');
    await setDoc(doc(db, 'households/h1/people/p2'), { displayName: 'Lia', uid: 'lia' });
    await assertFails(deleteDoc(doc(db, 'households/h1')));
    const batch = writeBatch(db);
    batch.delete(doc(db, 'households/h1/people/p2'));
    batch.update(doc(db, 'households/h1'), { memberUids: arrayRemove('lia'), adminUids: arrayRemove('lia') });
    await assertSucceeds(batch.commit());
  });

  it('strangers cannot delete a household', async () => {
    await assertFails(deleteDoc(doc(as('mallory'), 'households/h1')));
  });

  it('only the own invitations can be found and deleted', async () => {
    const own = (uid: string, createdBy: string) => query(collection(as(uid), 'invites'), where('createdBy', '==', createdBy));
    await assertSucceeds(getDocs(own('garrit', 'garrit')));
    await assertFails(getDocs(own('mallory', 'garrit')));
    await assertSucceeds(deleteDoc(doc(as('garrit'), 'invites/VALID1')));
  });
});

describe('Invitation', () => {
  it('joining with a valid code', async () => {
    await assertSucceeds(join('lia', 'VALID1'));
    await assertSucceeds(getDoc(doc(as('lia'), 'households/h1/shoppingItems/i1')));
  });

  it('a code can only be used once', async () => {
    await assertSucceeds(join('lia', 'VALID1'));
    await assertFails(join('mallory', 'VALID1'));
  });

  it('expired, used and unknown codes are rejected', async () => {
    await assertFails(join('lia', 'OLD111'));
    await assertFails(join('lia', 'USED11'));
    await assertFails(join('lia', 'NOPE11'));
  });

  it('the code must belong to the household', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'households/other'), {
        name: 'Someone else',
        memberUids: ['someone'],
        activeModules: [],
        createdAt: Timestamp.now(),
      });
    });
    await assertFails(join('lia', 'VALID1', 'other'));
  });

  it('only the own uid may be added when joining', async () => {
    const db = as('lia');
    const batch = writeBatch(db);
    batch.update(doc(db, 'households/h1'), { memberUids: arrayUnion('lia', 'mallory'), inviteCode: 'VALID1' });
    batch.update(doc(db, 'invites/VALID1'), { usedAt: Timestamp.now() });
    await assertFails(batch.commit());

    await assertFails(updateDoc(doc(db, 'households/h1'), { memberUids: arrayUnion('lia'), inviteCode: 'VALID1', name: 'Mine' }));
  });

  it('only members create invitations, with a short validity', async () => {
    const invite = { householdId: 'h1', createdBy: 'garrit', expiresAt: inHours(4) };
    await assertSucceeds(setDoc(doc(as('garrit'), 'invites/NEW111'), invite));
    await assertFails(setDoc(doc(as('garrit'), 'invites/NEW222'), { ...invite, expiresAt: inHours(48) }));
    await assertFails(setDoc(doc(as('mallory'), 'invites/NEW333'), { ...invite, createdBy: 'mallory' }));
  });

  it('invitations can be fetched by code, but not listed', async () => {
    await assertSucceeds(getDoc(doc(as('lia'), 'invites/VALID1')));
    await assertFails(getDocs(collection(as('lia'), 'invites')));
  });

  it('a code cannot be marked as used without joining', async () => {
    await assertFails(updateDoc(doc(as('mallory'), 'invites/VALID1'), { usedAt: Timestamp.now() }));
  });
});

describe('Push notifications', () => {
  it('gives only the user access to their devices', async () => {
    await assertSucceeds(setDoc(doc(as('garrit'), 'users/garrit/devices/token'), { language: 'en' }));
    await assertSucceeds(getDoc(doc(as('garrit'), 'users/garrit/devices/token')));
    await assertFails(getDoc(doc(as('lia'), 'users/garrit/devices/token')));
    await assertFails(setDoc(doc(as('lia'), 'users/garrit/devices/other'), { language: 'en' }));
    await assertSucceeds(deleteDoc(doc(as('garrit'), 'users/garrit/devices/token')));
  });

  it('gives nobody access to the collected additions', async () => {
    await assertFails(getDoc(doc(as('garrit'), 'shoppingBursts/h1')));
    await assertFails(setDoc(doc(as('garrit'), 'shoppingBursts/h1'), { itemIds: [] }));
  });
});

describe('Legacy: data of the previous Flutter app', () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'households/old1'), { name: 'Old' });
      await setDoc(doc(db, 'households/old1/members/anna'), {});
      await setDoc(doc(db, 'households/old1/lists/l1'), { name: 'Groceries' });
      await setDoc(doc(db, 'households/old1/lists/l1/items/i1'), { text: 'Milk', checked: false });
      await setDoc(doc(db, 'households/old1/templates/t1'), { name: 'Template' });
    });
  });

  it('reading and writing the own user profile, but not those of others', async () => {
    await assertSucceeds(setDoc(doc(as('anna'), 'users/anna'), { households: ['old1'] }));
    await assertSucceeds(getDoc(doc(as('anna'), 'users/anna')));
    await assertFails(getDoc(doc(as('bob'), 'users/anna')));
  });

  it('members keep working with household, lists and templates', async () => {
    const db = as('anna');
    await assertSucceeds(getDoc(doc(db, 'households/old1')));
    await assertSucceeds(updateDoc(doc(db, 'households/old1'), { name: 'Renamed' }));
    await assertSucceeds(getDocs(collection(db, 'households/old1/lists')));
    await assertSucceeds(getDocs(query(collection(db, 'households/old1/lists/l1/items'), where('checked', '==', false))));
    await assertSucceeds(setDoc(doc(db, 'households/old1/lists/l1/items/i2'), { text: 'Bread', checked: false }));
    await assertSucceeds(updateDoc(doc(db, 'households/old1/lists/l1/items/i1'), { checked: true }));
    await assertSucceeds(getDocs(collection(db, 'households/old1/templates')));
    await assertSucceeds(deleteDoc(doc(db, 'households/old1/members/anna')));
  });

  it('creating a household: first the document, then oneself as a member', async () => {
    const db = as('carl');
    await assertSucceeds(setDoc(doc(db, 'households/old2'), { name: 'New in the old app' }));
    await assertSucceeds(setDoc(doc(db, 'households/old2/members/carl'), {}));
    await assertSucceeds(setDoc(doc(db, 'households/old2/lists/l1'), { name: 'Groceries' }));
  });

  it('the last member deletes an old household together with their membership', async () => {
    const db = as('anna');
    await assertSucceeds(getDocs(collection(db, 'households/old1/members')));
    await assertSucceeds(deleteDoc(doc(db, 'households/old1/lists/l1/items/i1')));
    const batch = writeBatch(db);
    batch.delete(doc(db, 'households/old1/members/anna'));
    batch.delete(doc(db, 'households/old1'));
    await assertSucceeds(batch.commit());
    await assertSucceeds(deleteDoc(doc(db, 'users/anna')));
  });

  it('strangers cannot access old households', async () => {
    await assertFails(getDoc(doc(as('bob'), 'households/old1')));
    await assertFails(getDoc(doc(as('bob'), 'households/old1/lists/l1/items/i1')));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'households/old1')));
  });

  it('old rules do not open up new households', async () => {
    const db = as('mallory');
    await assertFails(setDoc(doc(db, 'households/h1/members/mallory'), {}));
    // Even an existing members document grants no rights in a new household.
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'households/h1/members/mallory'), {}));
    await assertFails(getDoc(doc(db, 'households/h1')));
    await assertFails(getDoc(doc(db, 'households/h1/shoppingItems/i1')));
    await assertFails(getDocs(collection(db, 'households/h1/lists')));
    await assertFails(updateDoc(doc(db, 'households/h1'), { name: 'Taken over' }));
    await assertFails(deleteDoc(doc(db, 'households/h1')));
  });

  it('importing into a new household: read everything, write it together and mark the old one', async () => {
    const db = as('anna');
    await assertSucceeds(
      setDoc(doc(db, 'households/new1'), { name: 'New', memberUids: ['anna'], activeModules: [], createdAt: Timestamp.now() }),
    );
    await assertSucceeds(getDocs(collection(db, 'households/old1/lists/l1/items')));
    await assertSucceeds(getDocs(collection(db, 'households/old1/templates/t1/items')));
    const write = (target: string, legacy: string) => {
      const batch = writeBatch(db);
      batch.set(doc(db, `households/${target}/shoppingItems/legacy-i1`), { ingredientId: 'milk' });
      batch.update(doc(db, `households/${target}`), { activeModules: arrayUnion('recipes') });
      batch.update(doc(db, `households/${legacy}`), { importedInto: arrayUnion(target) });
      return batch.commit();
    };
    await assertSucceeds(write('new1', 'old1'));
    // Neither into the households of others nor out of them.
    await assertFails(write('h1', 'old1'));
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'households/old9'), { name: 'Someone else' }));
    await assertFails(write('new1', 'old9'));
  });

  it('memberUids cannot be added to an old household afterwards', async () => {
    await assertFails(updateDoc(doc(as('anna'), 'households/old1'), { memberUids: ['anna'] }));
  });
});

describe('Feedback', () => {
  const message = { type: 'message', text: 'Sort recipes', app: 'Fling 1.3.0', device: 'Pixel 7', createdAt: Timestamp.now() };
  const page = { type: 'import', url: 'https://example.com', error: 'No recipe', app: 'Fling 1.3.0', createdAt: Timestamp.now() };
  const lia = () => env.authenticatedContext('lia', { email: 'lia@example.com' }).firestore();
  const replyTo = { uid: 'lia', email: 'lia@example.com' };
  const send = (data: object, db = lia()) => setDoc(doc(collection(db, 'feedback')), data);

  it('can be sent by anyone with an account', async () => {
    await assertSucceeds(send(message));
    await assertSucceeds(send({ ...message, type: 'crash', error: 'x is undefined' }));
    await assertSucceeds(send(page));
    await assertFails(send(message, env.unauthenticatedContext().firestore()));
  });

  it('only contains what the app sends', async () => {
    const { text: _text, ...withoutText } = message;
    const { app: _app, ...withoutApp } = message;
    await assertFails(send(withoutText));
    await assertFails(send(withoutApp));
    await assertFails(send({ ...message, type: 'import' }));
    await assertFails(send({ ...message, type: 'other' }));
    await assertFails(send({ ...message, text: '' }));
    await assertFails(send({ ...message, text: 5 }));
    await assertFails(send({ ...message, extra: true }));
    await assertFails(send({ ...message, createdAt: 'today' }));
    await assertSucceeds(send({ ...message, text: 'x'.repeat(5000) }));
    await assertFails(send({ ...message, text: 'x'.repeat(5001) }));
  });

  it('names nobody else to reply to', async () => {
    await assertSucceeds(send({ ...message, ...replyTo }));
    await assertFails(send({ ...message, uid: 'lia' }));
    await assertFails(send({ ...message, email: 'lia@example.com' }));
    await assertFails(send({ ...message, uid: 'garrit', email: 'lia@example.com' }));
    await assertFails(send({ ...message, uid: 'lia', email: 'garrit@example.com' }));
  });

  it('can only be found and deleted by whoever left their address, and changed by nobody', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'feedback/mine'), { ...message, ...replyTo });
      await setDoc(doc(ctx.firestore(), 'feedback/anonymous'), message);
    });
    const own = (db: ReturnType<typeof as>, uid: string) => getDocs(query(collection(db, 'feedback'), where('uid', '==', uid)));
    await assertSucceeds(own(lia(), 'lia'));
    await assertFails(own(as('mallory'), 'lia'));
    await assertFails(getDocs(collection(lia(), 'feedback')));
    await assertFails(getDoc(doc(lia(), 'feedback/anonymous')));
    await assertFails(deleteDoc(doc(lia(), 'feedback/anonymous')));
    await assertFails(updateDoc(doc(lia(), 'feedback/mine'), { text: 'Changed' }));
    await assertFails(deleteDoc(doc(as('mallory'), 'feedback/mine')));
    await assertSucceeds(deleteDoc(doc(lia(), 'feedback/mine')));
  });

  it('does not let anyone make themselves a maintainer', async () => {
    await assertFails(setDoc(doc(lia(), 'maintainers/lia'), {}));
    await assertFails(getDocs(collection(lia(), 'maintainers')));
  });
});

describe('Invitation links', () => {
  const token = 'l1nk'.padEnd(25, '0');
  const link = { householdId: 'h1', createdBy: 'garrit', expiresAt: inHours(7 * 24), pair: 'CODE11', householdName: 'Home', inviterName: 'Garrit' };
  const invite = (code: string) => doc(as('garrit'), `invites/${code}`);

  it('last a week, short codes only a day', async () => {
    await assertSucceeds(setDoc(invite(token), link));
    await assertFails(setDoc(invite('CODE11'), link));
    await assertFails(setDoc(invite(token.replace('l', 'm')), { ...link, expiresAt: inHours(9 * 24) }));
  });

  it('can be read without an account, short codes cannot', async () => {
    const anyone = env.unauthenticatedContext().firestore();
    await assertSucceeds(setDoc(invite(token), link));
    await assertSucceeds(getDoc(doc(anyone, `invites/${token}`)));
    await assertFails(getDoc(doc(anyone, 'invites/VALID1')));
    await assertFails(getDocs(collection(anyone, 'invites')));
  });

  it('can be withdrawn and brought back with the same link and code', async () => {
    const code = { householdId: 'h1', createdBy: 'garrit', expiresAt: inHours(4), pair: token };
    const db = as('garrit');
    const both = (change: (batch: ReturnType<typeof writeBatch>) => void) => {
      const batch = writeBatch(db);
      change(batch);
      return batch.commit();
    };
    const restore = () =>
      both((batch) => void batch.set(doc(db, `invites/${token}`), link).set(doc(db, 'invites/CODE11'), code));
    await assertSucceeds(restore());
    await assertSucceeds(both((batch) => void batch.delete(doc(db, `invites/${token}`)).delete(doc(db, 'invites/CODE11'))));
    await assertFails(join('lia', token));
    await assertSucceeds(restore());
    await assertSucceeds(join('lia', token));
  });

  it('let someone join once, and the short code goes with them', async () => {
    await assertSucceeds(setDoc(invite(token), link));
    await assertSucceeds(setDoc(invite('CODE11'), { householdId: 'h1', createdBy: 'garrit', expiresAt: inHours(4), pair: token }));
    await assertSucceeds(join('lia', token));
    await assertSucceeds(updateDoc(doc(as('lia'), 'invites/CODE11'), { usedAt: Timestamp.now() }));
    await assertFails(join('mallory', token));
    await assertFails(join('mallory', 'CODE11'));
  });
});

describe('Shared recipes', () => {
  const id = 'shared'.padEnd(25, '0');
  const page = { name: 'Soup', servings: 4, ingredients: ['1 onion'], steps: ['Cook.'], language: 'en' };
  const anyone = () => env.unauthenticatedContext().firestore();
  const recipe = (uid = 'garrit') => doc(as(uid), 'households/h1/recipes/r1');

  /** Writes page, owner and link like the app does. */
  function share(uid: string, { hid = 'h1', data = page as object, shareId = id } = {}) {
    const db = as(uid);
    const batch = writeBatch(db);
    batch.set(doc(db, `sharedRecipes/${shareId}/private/owner`), { householdId: hid, recipeId: 'r1' });
    batch.set(doc(db, `sharedRecipes/${shareId}`), data);
    batch.update(doc(db, `households/${hid}/recipes/r1`), { share: { id: shareId } });
    return batch.commit();
  }

  beforeEach(() =>
    env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'households/h1/recipes/r1'), { name: 'Soup' });
      await setDoc(doc(db, 'households/h2'), { name: 'Other', memberUids: ['mallory'] });
      await setDoc(doc(db, 'households/h2/recipes/r1'), { name: 'Soup' });
    }),
  );

  it('can be read by everyone who has the link, but not listed', async () => {
    await assertSucceeds(share('garrit'));
    await assertSucceeds(getDoc(doc(anyone(), `sharedRecipes/${id}`)));
    await assertFails(getDocs(collection(anyone(), 'sharedRecipes')));
    await assertFails(getDocs(collection(as('garrit'), 'sharedRecipes')));
  });

  it('do not tell strangers which household they belong to', async () => {
    await assertSucceeds(share('garrit'));
    const owner = `sharedRecipes/${id}/private/owner`;
    await assertSucceeds(getDoc(doc(as('garrit'), owner)));
    await assertFails(getDoc(doc(anyone(), owner)));
    await assertFails(getDoc(doc(as('mallory'), owner)));
  });

  it('can be updated by the household', async () => {
    await assertSucceeds(share('garrit'));
    await assertSucceeds(share('garrit', { data: { ...page, name: 'Better soup' } }));
  });

  it('can no longer be read once the recipe has another link, none, or is deleted', async () => {
    const read = () => getDoc(doc(anyone(), `sharedRecipes/${id}`));
    await assertSucceeds(share('garrit'));
    await assertSucceeds(updateDoc(recipe(), { share: { id: 'other' } }));
    await assertFails(read());
    await assertSucceeds(share('garrit'));
    await assertSucceeds(updateDoc(recipe(), { share: deleteField() }));
    await assertFails(read());
    await assertSucceeds(share('garrit'));
    await assertSucceeds(deleteDoc(recipe()));
    await assertFails(read());
  });

  it('cannot be taken over by someone who has the link', async () => {
    await assertSucceeds(share('garrit'));
    await assertFails(share('mallory', { hid: 'h2' }));
    await assertFails(setDoc(doc(as('mallory'), `sharedRecipes/${id}`), page));
    await assertFails(setDoc(doc(as('mallory'), `sharedRecipes/${id}/private/owner`), { householdId: 'h2', recipeId: 'r1' }));
    await assertFails(deleteDoc(doc(as('mallory'), `sharedRecipes/${id}`)));
  });

  it('only come from members, under an address nobody can guess, and hold nothing else', async () => {
    await assertFails(share('mallory'));
    await assertFails(share('garrit', { shareId: 'soup' }));
    await assertFails(share('garrit', { data: { ...page, householdId: 'h1' } }));
    await assertFails(share('garrit', { data: { ...page, name: 'x'.repeat(501) } }));
    await assertFails(setDoc(doc(as('garrit'), `sharedRecipes/${id}`), page));
  });

  it('are not counted by clients', async () => {
    await assertFails(getDoc(doc(as('garrit'), 'stats/2026-01')));
    await assertFails(setDoc(doc(as('garrit'), 'stats/2026-01'), { linksCreated: 1 }));
  });
});

describe('Lists shared by link', () => {
  const token = 'list'.padEnd(25, '0');
  const newToken = 'new'.padEnd(25, '0');
  const list = 'households/h1/checklists/party';
  const item = (id: string) => `households/h1/checklistItems/${id}`;
  const link = { householdId: 'h1', checklistId: 'party', listName: 'Party', inviterName: 'Garrit', guests: [] };
  const entry = (createdBy: string, more = {}) => ({
    checklistId: 'party',
    text: 'Salad',
    createdBy,
    createdAt: Timestamp.now(),
    checkedAt: null,
    ...more,
  });
  const guest = (uid: string, more = {}) => ({ id: uid, name: uid, account: false, link: token, ...more });
  const anyone = () => env.unauthenticatedContext().firestore();
  const change = (uid: string, data: object) => updateDoc(doc(as(uid), list), data);

  /** Like the app does it: without having read the list. */
  const joinList = (uid: string, more = {}, joining = uid) =>
    change(uid, { [`share.guests.${joining}`]: guest(joining, more), 'share.guestUids': arrayUnion(joining) });
  const leave = (uid: string, ...uids: string[]) => change(uid, { 'share.guestUids': arrayRemove(uid, ...uids) });
  const mine = (uid: string) =>
    getDocs(query(collectionGroup(as(uid), 'checklists'), where('share.guestUids', 'array-contains', uid)));
  const entries = (uid: string, listId = 'party') =>
    getDocs(query(collection(as(uid), 'households/h1/checklistItems'), where('checklistId', '==', listId)));

  beforeEach(() =>
    env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const share = { householdId: 'h1', sharedBy: 'p1', link: token, members: { p1: 'Garrit' }, guests: {}, guestUids: [] };
      await setDoc(doc(db, list), { name: 'Party', createdAt: Timestamp.now(), share });
      await setDoc(doc(db, 'households/h1/checklists/private'), { name: 'Private', createdAt: Timestamp.now() });
      await setDoc(doc(db, item('own')), entry('p1'));
      await setDoc(doc(db, item('private')), { ...entry('p1'), checklistId: 'private' });
      await setDoc(doc(db, 'households/h1/people/p1'), { displayName: 'Garrit' });
      await setDoc(doc(db, `listLinks/${token}`), link);
      await setDoc(doc(db, 'households/h2'), { name: 'Other', memberUids: ['mallory'] });
      await setDoc(doc(db, 'households/h2/checklists/party'), { name: 'Trap', createdAt: Timestamp.now() });
    }),
  );

  it('say what they lead to without an account, as long as the list names the link', async () => {
    const read = () => getDoc(doc(anyone(), `listLinks/${token}`));
    await assertSucceeds(read());
    await assertFails(getDocs(collection(as('tom'), 'listLinks')));
    await assertFails(getDoc(doc(anyone(), list)));
    await assertSucceeds(change('garrit', { 'share.link': deleteField() }));
    await assertFails(read());
    await assertSucceeds(change('garrit', { 'share.link': token }));
    await assertSucceeds(read());
    await assertSucceeds(deleteDoc(doc(as('garrit'), list)));
    await assertFails(read());
  });

  it('cannot be led elsewhere by someone who has the link', async () => {
    const write = (uid: string, data: object, id = token) => setDoc(doc(as(uid), `listLinks/${id}`), data);
    await assertFails(write('mallory', { ...link, householdId: 'h2' }));
    await assertFails(write('mallory', link, newToken));
    await assertFails(write('garrit', link, 'party'));
    await assertFails(write('garrit', { ...link, memberUids: ['garrit'] }));
    await assertSucceeds(write('garrit', link, newToken));
    await assertSucceeds(write('garrit', { ...link, listName: 'Birthday' }));
  });

  it('let someone join with the link, and only themselves', async () => {
    await assertFails(entries('tom'));
    await assertFails(joinList('tom', { link: newToken }));
    await assertFails(joinList('tom', {}, 'mia'));
    await assertFails(joinList('tom', { name: '' }));
    await assertFails(change('tom', { 'share.guestUids': arrayUnion('tom') }));
    await assertFails(change('tom', { name: 'Mine', 'share.guests.tom': guest('tom'), 'share.guestUids': arrayUnion('tom') }));
    await assertSucceeds(joinList('tom'));
    // Again does no harm.
    await assertSucceeds(joinList('tom'));
    await assertSucceeds(entries('tom'));
    await assertSucceeds(getDoc(doc(as('tom'), list)));
  });

  it('let nobody join once the link is turned off or replaced', async () => {
    await assertSucceeds(joinList('tom'));
    await assertSucceeds(change('garrit', { 'share.link': deleteField() }));
    await assertFails(joinList('mia'));
    await assertSucceeds(entries('tom'));
    await assertSucceeds(change('garrit', { 'share.link': newToken }));
    await assertFails(joinList('mia'));
    await assertSucceeds(joinList('mia', { link: newToken }));
  });

  it('are found by the guests, but no others', async () => {
    await assertSucceeds(joinList('tom'));
    await assertSucceeds(mine('tom'));
    await assertSucceeds(mine('mia'));
    await assertFails(getDocs(query(collectionGroup(as('mia'), 'checklists'), where('share.guestUids', 'array-contains', 'tom'))));
    await assertFails(getDocs(collectionGroup(as('tom'), 'checklists')));
    await assertFails(getDocs(collection(as('tom'), 'households/h1/checklists')));
  });

  it('give access to nothing else in the household', async () => {
    await assertSucceeds(joinList('tom'));
    const db = as('tom');
    for (const path of ['households/h1', 'households/h1/people/p1', 'households/h1/shoppingItems/i1', 'households/h1/savingsEntries/s1', 'households/h1/checklists/private', item('private')]) {
      await assertFails(getDoc(doc(db, path)));
    }
    await assertFails(entries('tom', 'private'));
    await assertFails(getDocs(collection(db, 'households/h1/checklistItems')));
    await assertFails(setDoc(doc(db, item('t1')), { ...entry('tom'), checklistId: 'private' }));
    await assertFails(updateDoc(doc(db, item('private')), { checkedAt: Timestamp.now(), checkedBy: 'tom' }));
  });

  it('let guests add entries, check off all of them, and change and delete their own', async () => {
    await assertSucceeds(joinList('tom'));
    const db = as('tom');
    await assertSucceeds(setDoc(doc(db, item('t1')), entry('tom')));
    await assertFails(setDoc(doc(db, item('t2')), entry('p1')));
    await assertFails(setDoc(doc(db, item('t2')), entry('tom', { text: 'x'.repeat(2001) })));
    await assertFails(setDoc(doc(db, item('t2')), entry('tom', { color: 'x' })));
    await assertFails(setDoc(doc(db, item('t2')), entry('tom', { note: 'x'.repeat(2001) })));
    await assertSucceeds(setDoc(doc(db, item('t2')), entry('tom', { note: 'With egg' })));

    const check = (checkedBy: string) => updateDoc(doc(db, item('own')), { checkedAt: Timestamp.now(), checkedBy });
    await assertFails(check('p1'));
    await assertSucceeds(check('tom'));
    await assertSucceeds(updateDoc(doc(as('garrit'), item('own')), { checkedAt: Timestamp.now(), checkedBy: 'p1' }));
    await assertSucceeds(updateDoc(doc(db, item('own')), { checkedAt: null }));

    await assertSucceeds(updateDoc(doc(db, item('t1')), { text: 'Potato salad' }));
    await assertFails(updateDoc(doc(db, item('t1')), { checklistId: 'private' }));
    await assertSucceeds(updateDoc(doc(db, item('t1')), { note: 'Without egg' }));
    await assertFails(updateDoc(doc(db, item('t1')), { note: 5 }));
    await assertSucceeds(updateDoc(doc(db, item('t1')), { note: deleteField() }));
    await assertFails(updateDoc(doc(db, item('own')), { text: 'Nothing' }));
    await assertFails(updateDoc(doc(db, item('own')), { note: 'Nothing' }));
    await assertFails(deleteDoc(doc(db, item('own'))));
    await assertSucceeds(deleteDoc(doc(db, item('t1'))));
    await assertSucceeds(setDoc(doc(db, item('t1')), entry('tom', { restored: true, checkedAt: Timestamp.now(), checkedBy: 'p1' })));
  });

  it('let guests set the due date of their own entries, and only put back those of others', async () => {
    await assertSucceeds(joinList('tom'));
    const db = as('tom');
    const dueOn = '2027-01-08';
    const change = (id: string, data: object) => updateDoc(doc(db, item(id)), data);
    const done = { checkedAt: Timestamp.now(), checkedBy: 'tom' };
    await assertSucceeds(setDoc(doc(db, item('t1')), entry('tom', { dueOn })));
    for (const wrong of ['2027-13-01', 'tomorrow', `${dueOn}T08:00`, 5, null]) {
      await assertFails(setDoc(doc(db, item('t2')), entry('tom', { dueOn: wrong })));
      await assertFails(change('t1', { dueOn: wrong }));
    }
    await assertSucceeds(change('t1', { dueOn: '2027-01-09' }));
    await assertSucceeds(change('t1', { dueOn: deleteField() }));

    await assertFails(change('own', { dueOn }));
    await assertSucceeds(updateDoc(doc(as('garrit'), item('own')), { dueOn }));
    await assertFails(change('own', { dueOn: deleteField() }));
    await assertFails(change('own', { ...done, dueOn: '2027-01-09' }));
    await assertSucceeds(change('own', done));
    // "Put all back" and undo.
    await assertFails(change('own', { checkedAt: null, dueOn: '2027-01-09' }));
    await assertSucceeds(change('own', { checkedAt: null, dueOn: deleteField() }));
    await assertFails(change('own', { ...done, dueOn: 'never' }));
    await assertSucceeds(change('own', { ...done, dueOn }));
  });

  it('leave the list itself, its link and its guests to the household', async () => {
    await assertSucceeds(joinList('tom'));
    await assertSucceeds(joinList('mia'));
    await assertFails(change('tom', { name: 'Mine' }));
    await assertFails(change('tom', { 'share.link': deleteField() }));
    await assertFails(change('tom', { 'share.guestUids': arrayRemove('mia') }));
    await assertFails(change('tom', { 'share.guests.mia.name': 'Mallory' }));
    await assertFails(deleteDoc(doc(as('tom'), list)));
    await assertSucceeds(change('garrit', { 'share.guestUids': arrayRemove('mia'), 'share.link': deleteField() }));
    await assertFails(entries('mia'));
    await assertFails(joinList('mia'));
    await assertSucceeds(entries('tom'));
  });

  it('let a guest without an account come back on another device, but nobody pose as someone else', async () => {
    await assertSucceeds(joinList('tom'));
    await assertSucceeds(joinList('mia', { account: true }));
    await assertFails(joinList('tomsLaptop', { id: 'mia' }));
    await assertFails(joinList('tomsLaptop', { id: 'p1' }));
    await assertSucceeds(joinList('tomsLaptop', { id: 'tom', name: 'Tom' }));
    await assertSucceeds(setDoc(doc(as('tom'), item('t1')), entry('tom')));
    await assertSucceeds(deleteDoc(doc(as('tomsLaptop'), item('t1'))));
    await assertSucceeds(leave('tomsLaptop', 'tom'));
    await assertFails(entries('tom'));
    await assertFails(entries('tomsLaptop'));
  });

  it('let the account of a guest take over their place, also once the link is turned off', async () => {
    await assertSucceeds(joinList('tom'));
    await assertSucceeds(change('garrit', { 'share.link': deleteField() }));
    const takeOver = (key: string) => joinList('account', { id: 'tom', account: true, from: 'tom', key });
    await assertFails(takeOver('secret'));
    await assertFails(change('mallory', { 'share.guests.tom.handover': 'secret' }));
    await assertSucceeds(change('tom', { 'share.guests.tom.handover': 'secret' }));
    await assertFails(takeOver('guess'));
    await assertFails(joinList('account', { id: 'account', account: true, from: 'tom', key: 'secret' }));
    await assertSucceeds(takeOver('secret'));
    await assertSucceeds(entries('account'));
  });

  it('can be left, on request without leaving the name behind', async () => {
    await assertSucceeds(joinList('tom'));
    await assertSucceeds(joinList('mia'));
    await assertFails(change('tom', { 'share.guests.tom.id': 'mia' }));
    await assertSucceeds(change('tom', { 'share.guests.tom.name': 'Thomas' }));
    await assertFails(leave('tom', 'mia'));
    await assertSucceeds(leave('tom'));
    await assertFails(entries('tom'));
    await assertSucceeds(change('mia', { 'share.guestUids': arrayRemove('mia'), 'share.guests.mia': deleteField() }));
  });
});
