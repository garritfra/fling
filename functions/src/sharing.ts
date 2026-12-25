import { FieldValue, type DocumentSnapshot, type Firestore } from 'firebase-admin/firestore';
import type { SharedRecipeOwner } from '../../schema/index.js';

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

export async function onInviteChange(db: Firestore, id: string, { before, after }: Change): Promise<void> {
  if (!after.exists || before.get('usedAt') || !after.get('usedAt')) return;
  // Using a link also marks its code and the other way around. Only the one that was used counts.
  const household = await db.doc(`households/${after.get('householdId')}`).get();
  if (household.get('inviteCode') === id) await count(db, 'invitationsUsed');
}
