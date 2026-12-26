import { collection, doc } from '@react-native-firebase/firestore';
import { db } from './firebase';

/** Everything lives under households/{householdId}/. */
export const householdRef = (householdId: string) => doc(db, 'households', householdId);

export const householdCollection = (householdId: string, name: string) =>
  collection(db, 'households', householdId, name);

/**
 * Everything in a household except its people. Add new collections here, otherwise they are left
 * behind when an account is deleted.
 */
export const contentCollections = [
  'shoppingItems',
  'recipes',
  'recipeDrafts',
  'ingredients',
  'labels',
  'lists',
  'mealPlanEntries',
  'mealPlanDays',
  'mealPlanRecipes',
];

export const inviteRef = (code: string) => doc(db, 'invites', code);
