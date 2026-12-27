import { deleteUser, type User } from '@react-native-firebase/auth';
import { collection, deleteField, getDocsFromServer, query, where } from '@react-native-firebase/firestore';
import type { Household, WithId } from '../../schema';
import { forgetGoogleAccount, reauthenticate, signOut } from './auth';
import { deleteDevices } from './devices';
import { deleteFeedback } from './feedback';
import { commitInBatches, db, type Batch } from './firebase';
import { withoutMember } from './household';
import { householdCollection, householdRef } from './paths';

/**
 * Leaves a household and removes the user's person. Without other members, a Cloud Function then deletes it with
 * everything in it. Otherwise the user's entries stay for the others, but links to recipes that they shared stop
 * working: they put them on the internet, and nobody else may know of them.
 */
async function leaveForGood(household: WithId<Pick<Household, 'memberUids'>>, uid: string): Promise<void> {
  const people = await getDocsFromServer(query(householdCollection(household.id, 'people'), where('uid', '==', uid)));
  const personIds = people.docs.map((d) => d.id);
  const recipes = await getDocsFromServer(householdCollection(household.id, 'recipes'));
  const shared = recipes.docs.filter((d) => personIds.includes(d.data().share?.sharedBy));
  await commitInBatches([
    ...shared.map((d) => (batch: Batch) => void batch.update(d.ref, { share: deleteField() })),
    ...people.docs.map((d) => (batch: Batch) => void batch.delete(d.ref)),
    (batch) => void batch.update(householdRef(household.id), withoutMember(household, uid)),
  ]);
}

async function deleteUserData(uid: string, deleteOtherData: (uid: string) => Promise<void>): Promise<void> {
  const invites = await getDocsFromServer(query(collection(db, 'invites'), where('createdBy', '==', uid)));
  await commitInBatches(invites.docs.map((d) => (batch) => void batch.delete(d.ref)));
  await deleteDevices(uid);
  await deleteFeedback(uid);
  await deleteOtherData(uid);
  // Last, because the app has nothing to show without a household.
  const households = await getDocsFromServer(
    query(collection(db, 'households'), where('memberUids', 'array-contains', uid)),
  );
  for (const household of households.docs) await leaveForGood({ id: household.id, memberUids: household.data().memberUids }, uid);
}

let deletingUid: string | undefined;

/** While it runs, the households disappear one by one. The session must not replace them or report a removal. */
export function isDeletingAccount(uid: string): boolean {
  return deletingUid === uid;
}

/** Some data may already be gone. The user is signed out and can sign in again to repeat the deletion. */
export class IncompleteDeletionError extends Error {}

/**
 * Deletes the account and its data. Returns false if the user cancels the Google dialog.
 *
 * The user confirms who they are first: Firebase only deletes accounts with a recent sign-in, and
 * that must not fail after the data is gone.
 *
 * `deleteOtherData` deletes what the old app stored and leaves lists of others. It is passed in because the core knows
 * neither the import nor the modules.
 */
export async function deleteAccount(
  user: User,
  password: string,
  deleteOtherData: (uid: string) => Promise<void>,
): Promise<boolean> {
  if (!(await reauthenticate(user, password))) return false;
  deletingUid = user.uid;
  try {
    await deleteUserData(user.uid, deleteOtherData);
    await deleteUser(user);
  } catch (error) {
    console.warn('Account deletion failed', error);
    await signOut();
    deletingUid = undefined;
    throw new IncompleteDeletionError();
  }
  await forgetGoogleAccount();
  return true;
}
