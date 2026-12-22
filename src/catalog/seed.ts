import { Timestamp, doc, getDocsFromServer, writeBatch } from '@react-native-firebase/firestore';
import type { Label, List } from '../../schema';
import { db } from '../core/firebase';
import { householdCollection, householdRef } from '../core/paths';
import { t } from '../i18n/core';
import { legacyCategoryLabelIds, seedLabels, seedList } from '../lib/seed';

type Batch = ReturnType<typeof writeBatch>;

/** Starter labels and the supermarket list, named in the current language. Fixed ids: running twice writes the same documents. */
function addSeed(batch: Batch, householdId: string): void {
  const now = Date.now();
  seedLabels.forEach((seed, index) => {
    // Ascending timestamps keep the order wherever things are sorted by creation.
    const label: Label = { name: t(seed.nameKey), createdAt: Timestamp.fromMillis(now + index) };
    batch.set(doc(householdCollection(householdId, 'labels'), seed.id), label);
  });
  const list: List = { name: t(seedList.nameKey), labelIds: seedList.labelIds, createdAt: Timestamp.fromMillis(now) };
  batch.set(doc(householdCollection(householdId, 'lists'), seedList.id), list);
}

/** For a household that was just created (and already marks itself as `labelsSeeded`). */
export function seedNewHousehold(householdId: string): Promise<void> {
  const batch = writeBatch(db);
  addSeed(batch, householdId);
  return batch.commit();
}

/**
 * One-time migration of an existing household: creates the starter content and turns the former
 * category of each item into its first label. Requires a connection; without one the fetch fails
 * and is retried on the next start.
 */
export async function migrateHouseholdToLabels(householdId: string): Promise<void> {
  const snapshot = await getDocsFromServer(householdCollection(householdId, 'ingredients'));
  const batch = writeBatch(db);
  addSeed(batch, householdId);
  for (const ingredient of snapshot.docs) {
    const data = ingredient.data();
    if (Array.isArray(data.labelIds)) continue;
    // `category` stays in place so that older app versions can still read the items.
    batch.update(ingredient.ref, { labelIds: legacyCategoryLabelIds(data.category) });
  }
  batch.update(householdRef(householdId), { labelsSeeded: true });
  await batch.commit();
}
