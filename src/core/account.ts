import { deleteUser, type User } from '@react-native-firebase/auth';
import { arrayRemove, collection, deleteField, getDocsFromServer, query, where } from '@react-native-firebase/firestore';
import { forgetGoogleAccount, reauthenticate, signOut } from './auth';
import { deleteDevices } from './devices';
import { deleteFeedback } from './feedback';
import { commitInBatches, db, type Batch } from './firebase';
import { contentCollections, householdCollection, householdRef } from './paths';

/** Deletes a household the user is the only member of, with everything in it. */
async function deleteHousehold(householdId: string): Promise<void> {
  const contents = await Promise.all(
    contentCollections.map((name) => getDocsFromServer(householdCollection(householdId, name))),
  );
  await commitInBatches(contents.flatMap(({ docs }) => docs.map((d) => (batch) => void batch.delete(d.ref))));
  // Access depends on the household document, so it goes last. The people go along with it: without
  // their person, the session would ask who the user is.
  const people = await getDocsFromServer(householdCollection(householdId, 'people'));
  await commitInBatches(
    [...people.docs.map((d) => d.ref), householdRef(householdId)].map((ref) => (batch) => void batch.delete(ref)),
  );
}

/**
 * Leaves a shared household and removes the user's person. Their entries stay for the others, but links to recipes
 * that they shared stop working: they put them on the internet, and nobody else may know of them.
 */
async function leaveSharedHousehold(householdId: string, uid: string): Promise<void> {
  const people = await getDocsFromServer(query(householdCollection(householdId, 'people'), where('uid', '==', uid)));
  const personIds = people.docs.map((d) => d.id);
  const recipes = await getDocsFromServer(householdCollection(householdId, 'recipes'));
  const shared = recipes.docs.filter((d) => personIds.includes(d.data().share?.sharedBy));
  await commitInBatches([
    ...shared.map((d) => (batch: Batch) => void batch.update(d.ref, { share: deleteField() })),
    ...people.docs.map((d) => (batch: Batch) => void batch.delete(d.ref)),
    (batch) => void batch.update(householdRef(householdId), { memberUids: arrayRemove(uid), adminUids: arrayRemove(uid) }),
  ]);
}

async function deleteUserData(uid: string, deleteLegacyData: (uid: string) => Promise<void>): Promise<void> {
  const invites = await getDocsFromServer(query(collection(db, 'invites'), where('createdBy', '==', uid)));
  await commitInBatches(invites.docs.map((d) => (batch) => void batch.delete(d.ref)));
  await deleteDevices(uid);
  await deleteFeedback(uid);
  await deleteLegacyData(uid);
  // Last, because the app has nothing to show without a household.
  const households = await getDocsFromServer(
    query(collection(db, 'households'), where('memberUids', 'array-contains', uid)),
  );
  for (const household of households.docs) {
    const isOnlyMember = household.data().memberUids.length === 1;
    await (isOnlyMember ? deleteHousehold(household.id) : leaveSharedHousehold(household.id, uid));
  }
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
 * `deleteLegacyData` deletes what the old app stored. It is passed in because the core does not know the import.
 */
export async function deleteAccount(
  user: User,
  password: string,
  deleteLegacyData: (uid: string) => Promise<void>,
): Promise<boolean> {
  if (!(await reauthenticate(user, password))) return false;
  deletingUid = user.uid;
  try {
    await deleteUserData(user.uid, deleteLegacyData);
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
