import { collection, doc } from '@react-native-firebase/firestore';
import { db } from './firebase';

/** Everything lives under households/{householdId}/. */
export const householdRef = (householdId: string) => doc(db, 'households', householdId);

export const householdCollection = (householdId: string, name: CollectionName) =>
  collection(db, 'households', householdId, name);

/**
 * All collections of a household, and whether something in them means that the household is in use. People, labels
 * and lists do not count, because every household starts with some.
 */
const collections = {
  people: false,
  labels: false,
  lists: false,
  ingredients: true,
  shoppingItems: true,
  checklists: true,
  checklistItems: true,
  recipes: true,
  recipeDrafts: true,
  mealPlanEntries: true,
  mealPlanDays: true,
  mealPlanRecipes: true,
} as const satisfies Record<string, boolean>;

export type CollectionName = keyof typeof collections;

export const contentCollections = (Object.keys(collections) as CollectionName[]).filter((name) => collections[name]);

export const listLinkRef = (token: string) => doc(db, 'listLinks', token);

export const inviteRef = (code: string) => doc(db, 'invites', code);
