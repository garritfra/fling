import { Timestamp, deleteField, doc, getDocFromServer, updateDoc } from '@react-native-firebase/firestore';
import { SharedRecipe, type Recipe, type RecipeShare, type SharedRecipeOwner, type WithId } from '../../../schema';
import { commitInBatches, db, fireAndForget, writeAll, type Batch } from '../../core/firebase';
import { newLinkToken } from '../../core/linkToken';
import { householdCollection } from '../../core/paths';
import { webOrigin } from '../../core/webOrigin';
import { currentLanguage } from '../../i18n/core';
import { recipePath, viewPath } from '../../lib/links';
import { serverProblem } from '../../lib/serverErrors';
import type { Undo } from '../../lib/undo';
import { fitsOnPage, toSharedRecipe } from './sharing';

/** Sharing recipes by link. The public page comes from the Cloud Functions, see functions/src/pages. */

const sharedRef = (id: string) => doc(db, 'sharedRecipes', id);

/** Not `doc(sharedRef(id), …)`: on Android, react-native-firebase throws for a document inside a document. */
const ownerRef = (id: string) => doc(db, 'sharedRecipes', id, 'private', 'owner');

export const recipeLink = (id: string) => webOrigin + recipePath(id);

/** The same page under an address that the Android app does not open itself. */
export const pageLink = (id: string) => webOrigin + viewPath(id);

/** The security rules would reject the page. */
export class RecipeTooLongError extends Error {}

/** Puts the recipe as it is now on its page. */
function publishing(householdId: string, recipe: WithId<Recipe>, share: RecipeShare): (batch: Batch) => void {
  const owner: SharedRecipeOwner = { householdId, recipeId: recipe.id };
  return (batch) => {
    batch.set(ownerRef(share.id), owner);
    batch.set(sharedRef(share.id), toSharedRecipe(recipe, currentLanguage()));
    batch.update(doc(householdCollection(householdId, 'recipes'), recipe.id), { share });
  };
}

/**
 * Creates the link of a recipe, or updates its page. Requires a connection: the link must work as soon as it is sent.
 */
export async function shareRecipe(householdId: string, recipe: WithId<Recipe>, personId: string): Promise<RecipeShare> {
  if (!fitsOnPage(toSharedRecipe(recipe, currentLanguage()))) throw new RecipeTooLongError();
  const share: RecipeShare = { id: recipe.share?.id ?? newLinkToken(), sharedAt: Timestamp.now(), sharedBy: personId };
  await commitInBatches([publishing(householdId, recipe, share)]);
  return share;
}

/** The link stops working right away, see `firestore.rules`. A Cloud Function deletes the page. */
export function stopSharing(householdId: string, recipe: WithId<Recipe>): Undo {
  const { share } = recipe;
  fireAndForget(updateDoc(doc(householdCollection(householdId, 'recipes'), recipe.id), { share: deleteField() }));
  return () => share && writeAll([publishing(householdId, recipe, share)]);
}

/** Brings back the pages of recipes that were deleted and restored. */
export function restorePages(householdId: string, recipes: WithId<Recipe>[]): void {
  writeAll(recipes.flatMap((recipe) => (recipe.share ? [publishing(householdId, recipe, recipe.share)] : [])));
}

/** Reads a shared recipe, also without being signed in. `failed`: it could not be read, `error` says why. */
export async function loadSharedRecipe(id: string): Promise<{ recipe?: SharedRecipe; problem?: 'failed' | 'gone'; error?: unknown }> {
  try {
    const parsed = SharedRecipe.safeParse((await getDocFromServer(sharedRef(id))).data());
    return parsed.success ? { recipe: parsed.data } : { problem: 'gone' };
  } catch (error) {
    // The security rules reject links that no longer work.
    return serverProblem(error) === 'denied' ? { problem: 'gone' } : { problem: 'failed', error };
  }
}
