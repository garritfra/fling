import {
  Timestamp,
  arrayUnion,
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
} from '@react-native-firebase/firestore';
import type { z } from 'zod';
import { Ingredient, Label, List, type WithId } from '../../schema';
import { currentLanguage, t } from '../i18n/core';
import { commitInBatches, db, type Batch } from '../core/firebase';
import { householdCollection, householdRef, type CollectionName } from '../core/paths';
import {
  LegacyHouseholdDoc,
  LegacyItemDoc,
  legacyHouseholdIds,
  type LegacyCollection,
  type LegacyHousehold,
} from './data';
import { planImport } from './plan';

/**
 * Import from the previous Flutter app. The old data stays unchanged; the old household only
 * remembers in `importedInto` where it was imported.
 *
 * As a one-time migration, this writes directly to the catalog, shopping list and recipes so that
 * everything arrives together. Reading and writing require a connection.
 */

/** The old app kept other collections in a household than this one. */
const legacyCollection = (householdId: string, name: 'members' | 'lists' | 'templates') =>
  collection(db, 'households', householdId, name);

/** `undefined` if the rules deny access, e.g. to a household the user has left since. */
async function ifAllowed<T>(read: Promise<T>): Promise<T | undefined> {
  try {
    return await read;
  } catch (error) {
    if ((error as { code?: string }).code === 'firestore/permission-denied') return undefined;
    throw error;
  }
}

async function loadAll<T>(source: ReturnType<typeof collection>, schema: z.ZodType<T>): Promise<WithId<T>[]> {
  const snapshot = await getDocsFromServer(source);
  return snapshot.docs.flatMap((d) => {
    const parsed = schema.safeParse(d.data());
    return parsed.success ? [{ ...parsed.data, id: d.id }] : [];
  });
}

/** Lists or templates of an old household with their entries. */
async function loadCollections(
  householdId: string,
  name: 'lists' | 'templates',
  fallbackName: string,
): Promise<LegacyCollection[]> {
  const snapshot = await getDocsFromServer(legacyCollection(householdId, name));
  const collections = await Promise.all(
    snapshot.docs.map(async (d) => ({
      id: d.id,
      name: String(d.data().name ?? '').trim() || fallbackName,
      items: await loadAll(collection(d.ref, 'items'), LegacyItemDoc),
    })),
  );
  return collections.sort((a, b) => a.name.localeCompare(b.name, currentLanguage()));
}

async function loadHousehold(legacyId: string, householdId: string): Promise<LegacyHousehold | undefined> {
  const snapshot = await ifAllowed(getDocFromServer(householdRef(legacyId)));
  // With `memberUids` it is a household of the new app.
  if (!snapshot?.exists() || snapshot.data()?.memberUids) return undefined;
  const { name, importedInto } = LegacyHouseholdDoc.parse(snapshot.data());
  if (importedInto.includes(householdId)) return undefined;
  const [lists, templates] = await Promise.all([
    loadCollections(legacyId, 'lists', t('legacy.listName')),
    loadCollections(legacyId, 'templates', t('legacy.templateName')),
  ]);
  if (lists.length === 0 && templates.length === 0) return undefined;
  return { id: legacyId, name: name.trim() || t('nav.household'), importedInto, lists, templates };
}

/** Old households of the user that have not been imported into the current household yet. */
export async function loadLegacyHouseholds(uid: string, householdId: string): Promise<LegacyHousehold[]> {
  const user = await ifAllowed(getDocFromServer(doc(db, 'users', uid)));
  const loaded = await Promise.all(legacyHouseholdIds(user?.data()).map((id) => loadHousehold(id, householdId)));
  return loaded.filter((household) => household !== undefined);
}

/** Imports the old households into the new one. Can be repeated, see `planImport`. */
export async function importLegacyHouseholds(
  householdId: string,
  personId: string,
  households: LegacyHousehold[],
): Promise<void> {
  const target = (name: CollectionName) => householdCollection(householdId, name);
  const [ingredients, labels, lists] = await Promise.all([
    loadAll(target('ingredients'), Ingredient),
    loadAll(target('labels'), Label),
    loadAll(target('lists'), List),
  ]);
  const start = Date.now();
  const plan = planImport(
    households,
    { ingredients, labels, lists },
    { personId, timestamp: (index) => Timestamp.fromMillis(start + index) },
  );

  const create = (name: CollectionName, entries: { id: string }[]) =>
    entries.map(({ id, ...data }) => (batch: Batch) => batch.set(doc(target(name), id), data));
  const writes: ((batch: Batch) => void)[] = [
    ...create('labels', plan.labels),
    ...create('lists', plan.lists),
    ...plan.listLabels.map(({ listId, labelIds }) => (batch: Batch) => {
      batch.update(doc(target('lists'), listId), { labelIds: arrayUnion(...labelIds) });
    }),
    ...create('ingredients', plan.ingredients),
    ...plan.ingredientLabels.map(({ ingredientId, labelIds }) => (batch: Batch) => {
      batch.update(doc(target('ingredients'), ingredientId), { labelIds: arrayUnion(...labelIds) });
    }),
    ...create('recipes', plan.recipes),
    ...create('shoppingItems', plan.shoppingItems),
    // Imported recipes should be visible even if the module was switched off before.
    ...(plan.recipes.length > 0
      ? [(batch: Batch) => void batch.update(householdRef(householdId), { activeModules: arrayUnion('recipes') })]
      : []),
    // Last: the old household only counts as imported once everything else has arrived.
    ...households.map(({ id }) => (batch: Batch) => {
      batch.update(householdRef(id), { importedInto: arrayUnion(householdId) });
    }),
  ];

  await commitInBatches(writes);
}

/**
 * Deletes what the old app stored about a user, when they delete their account: their profile, their
 * membership in old households, and the households nobody else is in.
 */
export async function deleteLegacyData(uid: string): Promise<void> {
  const userRef = doc(db, 'users', uid);
  const user = await getDocFromServer(userRef);
  for (const id of legacyHouseholdIds(user.data())) {
    const household = await ifAllowed(getDocFromServer(householdRef(id)));
    if (!household?.exists() || household.data()?.memberUids) continue;
    const members = await getDocsFromServer(legacyCollection(id, 'members'));
    const last: (typeof userRef)[] = [doc(legacyCollection(id, 'members'), uid)];
    if (members.docs.every((member) => member.id === uid)) {
      const collections = await Promise.all(
        (['lists', 'templates'] as const).map((name) => getDocsFromServer(legacyCollection(id, name))),
      );
      const parents = collections.flatMap((snapshot) => snapshot.docs.map((d) => d.ref));
      const items = await Promise.all(parents.map((parent) => getDocsFromServer(collection(parent, 'items'))));
      const refs = [...items.flatMap((snapshot) => snapshot.docs.map((d) => d.ref)), ...parents];
      await commitInBatches(refs.map((ref) => (batch) => void batch.delete(ref)));
      last.push(householdRef(id));
    }
    // The membership grants access to everything else, so it goes last.
    await commitInBatches(last.map((ref) => (batch) => void batch.delete(ref)));
  }
  await commitInBatches([(batch) => void batch.delete(userRef)]);
}
