import { FieldValue, type DocumentSnapshot, type Firestore } from 'firebase-admin/firestore';
import type { ListLink, ListShare, SharedRecipeOwner } from '../../schema/index.js';
import { returningGuests } from '../../src/modules/checklists/sharing.js';

/** What `stats/{month}` counts. Only numbers, nothing about who or what. */
type Count = 'linksCreated' | 'recipesSaved' | 'invitationsUsed';

async function count(db: Firestore, what: Count, now = new Date()): Promise<void> {
  await db.doc(`stats/${now.toISOString().slice(0, 7)}`).set({ [what]: FieldValue.increment(1) }, { merge: true });
}

type Change = { before: DocumentSnapshot; after: DocumentSnapshot };

/**
 * Deletes the page of a recipe that is no longer shared. The link has stopped working before, see `isShared` in
 * firestore.rules, so nothing depends on when this runs.
 */
async function deleteUnusedPage(db: Firestore, id: string, householdId: string, recipeId: string): Promise<void> {
  const page = db.doc(`sharedRecipes/${id}`);
  const owner = page.collection('private').doc('owner');
  await db.runTransaction(async (transaction) => {
    const [ownerDoc, recipe] = await transaction.getAll(owner, db.doc(`households/${householdId}/recipes/${recipeId}`));
    const data = ownerDoc.data() as SharedRecipeOwner | undefined;
    // The recipe can name any link, but only its own page goes with it.
    if (data?.householdId !== householdId || data.recipeId !== recipeId) return;
    // Shared again with "Undo" in the meantime.
    if (recipe.get('share.id') === id) return;
    transaction.delete(page);
    transaction.delete(owner);
  });
}

export async function onRecipeChange(
  db: Firestore,
  { before, after }: Change,
  { householdId, recipeId }: { householdId: string; recipeId: string },
): Promise<void> {
  const oldId: string | undefined = before.get('share.id');
  const newId: string | undefined = after.get('share.id');
  if (oldId && oldId !== newId) await deleteUnusedPage(db, oldId, householdId, recipeId);
  if (newId && !oldId && before.exists) await count(db, 'linksCreated');
  if (!before.exists && after.get('fromLink')) await count(db, 'recipesSaved');
}

/**
 * The link of a list has its own document, because whoever opens it cannot read the list yet. As with recipes, the list
 * decides whether the link works.
 */
export async function onListChange(
  db: Firestore,
  { before, after }: Change,
  { householdId, checklistId }: { householdId: string; checklistId: string },
): Promise<void> {
  const list = db.doc(`households/${householdId}/checklists/${checklistId}`);
  const links = new Set([before.get('share.link'), after.get('share.link')].filter((link) => typeof link === 'string'));
  for (const link of links) {
    const ref = db.doc(`listLinks/${link}`);
    await db.runTransaction(async (transaction) => {
      const [linkDoc, current] = await transaction.getAll(ref, list);
      const data = linkDoc.data() as ListLink | undefined;
      // A list can name any link, but only its own changes with it.
      if (data?.householdId !== householdId || data.checklistId !== checklistId) return;
      const share: ListShare | undefined = current.get('share');
      if (share?.link !== link) {
        transaction.delete(ref);
        return;
      }
      const listName = String(current.get('name')).slice(0, 500);
      const guests = returningGuests(share);
      if (listName === data.listName && JSON.stringify(guests) === JSON.stringify(data.guests)) return;
      transaction.update(ref, { listName, guests });
    });
  }
}

export async function onInviteChange(db: Firestore, id: string, { before, after }: Change): Promise<void> {
  if (!after.exists || before.get('usedAt') || !after.get('usedAt')) return;
  // Using a link also marks its code and the other way around. Only the one that was used counts.
  const household = await db.doc(`households/${after.get('householdId')}`).get();
  if (household.get('inviteCode') === id) await count(db, 'invitationsUsed');
}
