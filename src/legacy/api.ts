import {
  Timestamp,
  arrayUnion,
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  writeBatch,
} from '@react-native-firebase/firestore';
import type { z } from 'zod';
import { Ingredient, Label, List, type WithId } from '../../schema';
import { db } from '../core/firebase';
import { householdCollection, householdRef } from '../core/paths';
import {
  LegacyHouseholdDoc,
  LegacyItemDoc,
  legacyHouseholdIds,
  type LegacyCollection,
  type LegacyHousehold,
} from './data';
import { planImport } from './plan';

/**
 * Übernahme aus der bisherigen Flutter-App. Die alten Daten bleiben unverändert liegen; der alte
 * Haushalt merkt sich nur in `importedInto`, wohin er übernommen wurde.
 *
 * Schreibt als einmalige Umstellung direkt in Katalog, Einkaufsliste und Rezepte, damit alles
 * zusammen ankommt. Lesen und Schreiben brauchen Netz.
 */

const BATCH_SIZE = 400;
const COMMIT_TIMEOUT_MS = 20_000;

type Batch = ReturnType<typeof writeBatch>;

/** `undefined`, wenn die Rules den Zugriff verweigern, z. B. auf einen inzwischen verlassenen Haushalt. */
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

/** Listen oder Vorlagen eines alten Haushalts mit ihren Einträgen. */
async function loadCollections(
  householdId: string,
  name: 'lists' | 'templates',
  fallbackName: string,
): Promise<LegacyCollection[]> {
  const snapshot = await getDocsFromServer(householdCollection(householdId, name));
  const collections = await Promise.all(
    snapshot.docs.map(async (d) => ({
      id: d.id,
      name: String(d.data().name ?? '').trim() || fallbackName,
      items: await loadAll(collection(d.ref, 'items'), LegacyItemDoc),
    })),
  );
  return collections.sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

async function loadHousehold(legacyId: string, householdId: string): Promise<LegacyHousehold | undefined> {
  const snapshot = await ifAllowed(getDocFromServer(householdRef(legacyId)));
  // Mit `memberUids` ist es ein Haushalt der neuen App.
  if (!snapshot?.exists() || snapshot.data()?.memberUids) return undefined;
  const { name, importedInto } = LegacyHouseholdDoc.parse(snapshot.data());
  if (importedInto.includes(householdId)) return undefined;
  const [lists, templates] = await Promise.all([
    loadCollections(legacyId, 'lists', 'Liste'),
    loadCollections(legacyId, 'templates', 'Vorlage'),
  ]);
  if (lists.length === 0 && templates.length === 0) return undefined;
  return { id: legacyId, name: name.trim() || 'Haushalt', importedElsewhere: importedInto.length > 0, lists, templates };
}

/** Alte Haushalte des Nutzers, die in den aktuellen Haushalt noch nicht übernommen wurden. */
export async function loadLegacyHouseholds(uid: string, householdId: string): Promise<LegacyHousehold[]> {
  const user = await ifAllowed(getDocFromServer(doc(db, 'users', uid)));
  const loaded = await Promise.all(legacyHouseholdIds(user?.data()).map((id) => loadHousehold(id, householdId)));
  return loaded.filter((household) => household !== undefined);
}

/** Offline löst ein Commit nie auf – nach einer Weile abbrechen, der nächste Versuch schreibt dasselbe noch einmal. */
function commit(batch: Batch): Promise<void> {
  return Promise.race([
    batch.commit(),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Zeitüberschreitung')), COMMIT_TIMEOUT_MS)),
  ]);
}

/** Übernimmt die alten Haushalte in den neuen. Wiederholbar, siehe `planImport`. */
export async function importLegacyHouseholds(
  householdId: string,
  personId: string,
  households: LegacyHousehold[],
): Promise<void> {
  const target = (name: string) => householdCollection(householdId, name);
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

  const create = (name: string, entries: { id: string }[]) =>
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
    // Übernommene Rezepte sollen zu sehen sein, auch wenn das Modul bisher ausgeschaltet war.
    ...(plan.recipes.length > 0
      ? [(batch: Batch) => void batch.update(householdRef(householdId), { activeModules: arrayUnion('recipes') })]
      : []),
    // Zuletzt: Erst wenn alles andere angekommen ist, gilt der alte Haushalt als übernommen.
    ...households.map(({ id }) => (batch: Batch) => {
      batch.update(householdRef(id), { importedInto: arrayUnion(householdId) });
    }),
  ];

  for (let i = 0; i < writes.length; i += BATCH_SIZE) {
    const batch = writeBatch(db);
    writes.slice(i, i + BATCH_SIZE).forEach((write) => write(batch));
    await commit(batch);
  }
}
