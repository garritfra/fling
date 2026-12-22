import { Timestamp, doc, getDocsFromServer, writeBatch } from '@react-native-firebase/firestore';
import type { Label, List } from '../../schema';
import { db } from '../core/firebase';
import { householdCollection, householdRef } from '../core/paths';
import { legacyCategoryLabelIds, seedLabels, seedList } from '../lib/seed';

type Batch = ReturnType<typeof writeBatch>;

/** Start-Labels und die Liste "Supermarkt". Feste IDs: Doppeltes Ausführen schreibt dieselben Dokumente. */
function addSeed(batch: Batch, householdId: string): void {
  const now = Date.now();
  seedLabels.forEach((seed, index) => {
    // Aufsteigende Zeitstempel halten die Reihenfolge überall dort, wo nach Anlage sortiert wird.
    const label: Label = { name: seed.name, createdAt: Timestamp.fromMillis(now + index) };
    batch.set(doc(householdCollection(householdId, 'labels'), seed.id), label);
  });
  const list: List = { name: seedList.name, labelIds: seedList.labelIds, createdAt: Timestamp.fromMillis(now) };
  batch.set(doc(householdCollection(householdId, 'lists'), seedList.id), list);
}

/** Für einen gerade angelegten Haushalt (der sich selbst schon als `labelsSeeded` markiert). */
export function seedNewHousehold(householdId: string): Promise<void> {
  const batch = writeBatch(db);
  addSeed(batch, householdId);
  return batch.commit();
}

/**
 * Einmalige Umstellung eines bestehenden Haushalts: Startinhalt anlegen und aus der früheren
 * Kategorie jedes Artikels sein erstes Label machen. Braucht Netz; ohne Verbindung schlägt der
 * Abruf fehl und es wird beim nächsten Start erneut versucht.
 */
export async function migrateHouseholdToLabels(householdId: string): Promise<void> {
  const snapshot = await getDocsFromServer(householdCollection(householdId, 'ingredients'));
  const batch = writeBatch(db);
  addSeed(batch, householdId);
  for (const ingredient of snapshot.docs) {
    const data = ingredient.data();
    if (Array.isArray(data.labelIds)) continue;
    // `category` bleibt stehen, damit ältere App-Versionen die Artikel weiter lesen können.
    batch.update(ingredient.ref, { labelIds: legacyCategoryLabelIds(data.category) });
  }
  batch.update(householdRef(householdId), { labelsSeeded: true });
  await batch.commit();
}
