import {
  Timestamp,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocsFromCache,
  getDocsFromServer,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from '@react-native-firebase/firestore';
import { Invite, type Household, type Person, type WithId } from '../../schema';
import { seedNewHousehold } from '../catalog/seed';
import { t } from '../i18n/core';
import { adminsOf } from '../lib/households';
import { db, fireAndForget } from './firebase';
import { householdCollection, householdRef, inviteRef } from './paths';
import { useQuery } from './useQuery';

const defaultModules = ['shopping', 'recipes'];

/** Creates a household with a person for the user. This happens automatically on first sign-in. */
export function createHousehold(
  uid: string,
  displayName: string,
  name = t('household.defaultName', { name: displayName }),
): string {
  const ref = doc(collection(db, 'households'));
  const household: Household = {
    name,
    memberUids: [uid],
    adminUids: [uid],
    activeModules: defaultModules,
    labelsSeeded: true,
    createdAt: Timestamp.now(),
  };
  // Separate writes instead of a batch: the rule for subcollections uses get() to check that the
  // household already exists. The order is preserved offline too.
  fireAndForget(setDoc(ref, household));
  addPerson(ref.id, { displayName, uid });
  fireAndForget(seedNewHousehold(ref.id));
  return ref.id;
}

/**
 * Can the household be opened right now? Offline this only works if it was loaded on this device
 * before. Otherwise the app would stay empty after switching.
 */
export async function canOpenHousehold(householdId: string, uid: string): Promise<boolean> {
  const people = householdCollection(householdId, 'people');
  try {
    const cached = await getDocsFromCache(people);
    if (cached.docs.some((person) => person.data().uid === uid)) return true;
  } catch {
    // Nothing cached: the server decides.
  }
  try {
    await getDocsFromServer(people);
    return true;
  } catch {
    return false;
  }
}

export function renameHousehold(householdId: string, name: string): void {
  fireAndForget(updateDoc(householdRef(householdId), { name }));
}

/** Turns a module on or off for the whole household (entry in `activeModules`). */
export function setModuleActive(householdId: string, moduleId: string, active: boolean): void {
  fireAndForget(
    updateDoc(householdRef(householdId), { activeModules: active ? arrayUnion(moduleId) : arrayRemove(moduleId) }),
  );
}

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

export function addPerson(householdId: string, person: Person): string {
  const ref = doc(householdCollection(householdId, 'people'));
  fireAndForget(setDoc(ref, person));
  return ref.id;
}

export function renamePerson(householdId: string, personId: string, displayName: string): void {
  fireAndForget(updateDoc(doc(householdCollection(householdId, 'people'), personId), { displayName }));
}

/** Links an existing person (e.g. a guest) to the user's account. All their entries then belong to the user. */
export function claimPerson(householdId: string, personId: string, uid: string): void {
  fireAndForget(updateDoc(doc(householdCollection(householdId, 'people'), personId), { uid }));
}

/** Removes a guest from the household. The person is kept so that their entries still show their name. */
export function removeGuest(householdId: string, personId: string): void {
  fireAndForget(updateDoc(doc(householdCollection(householdId, 'people'), personId), { removedAt: Timestamp.now() }));
}

// ---------------------------------------------------------------------------
// Members with an account. The security rules only let admins make these changes.
// ---------------------------------------------------------------------------

/** Takes away a member's access. Their person is kept: entries still show their name, also if they join again. */
export function removeMember(householdId: string, uid: string): void {
  fireAndForget(
    updateDoc(householdRef(householdId), { memberUids: arrayRemove(uid), adminUids: arrayRemove(uid) }),
  );
}

export function setAdmin(household: WithId<Household>, uid: string, admin: boolean): void {
  // The current admins are written along, in case they are not stored yet (see `adminsOf`).
  const adminUids = admin ? arrayUnion(...adminsOf(household), uid) : arrayRemove(uid);
  fireAndForget(updateDoc(householdRef(household.id), { adminUids }));
}

// ---------------------------------------------------------------------------
// Invitations
// ---------------------------------------------------------------------------

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // without 0/O and 1/I
const INVITE_LENGTH = 6;
export const INVITE_VALIDITY_HOURS = 4;

function randomCode(): string {
  let code = '';
  for (let i = 0; i < INVITE_LENGTH; i++) {
    code += INVITE_ALPHABET[Math.floor(Math.random() * INVITE_ALPHABET.length)];
  }
  return code;
}

export function normalizeInviteCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Creates a short code that is valid for a few hours. Requires a connection (confirmed by the server). */
export async function createInvite(householdId: string, uid: string): Promise<WithId<Invite>> {
  const invite: Invite = {
    householdId,
    createdBy: uid,
    expiresAt: Timestamp.fromMillis(Date.now() + INVITE_VALIDITY_HOURS * 3600_000),
  };
  const code = randomCode();
  // Offline, setDoc would never resolve, so give up after a short time.
  await Promise.race([
    setDoc(inviteRef(code), invite),
    new Promise((_, reject) => setTimeout(() => reject(new Error('Timed out')), 10_000)),
  ]);
  return { ...invite, id: code };
}

/**
 * The invitations the user created, for all their households, including used and expired ones (see
 * `openInvites`). The security rules only allow listing one's own.
 */
export function useOwnInvites(uid: string) {
  return useQuery(`invites:${uid}`, () => query(collection(db, 'invites'), where('createdBy', '==', uid)), Invite);
}

/** Withdraws an invitation, e.g. because the code went to the wrong person. */
export function revokeInvite(code: string): void {
  fireAndForget(deleteDoc(inviteRef(code)));
}

/** The message is shown to the user and is already translated. */
export class JoinError extends Error {}

/**
 * Joins the household of the code and returns its id. The existing households (`households`) are kept.
 */
export async function joinHousehold(code: string, uid: string, households: WithId<Household>[]): Promise<string> {
  let snapshot;
  try {
    snapshot = await getDocFromServer(inviteRef(code));
  } catch {
    throw new JoinError(t('join.offline'));
  }
  const parsed = Invite.safeParse(snapshot.data());
  if (!snapshot.exists() || !parsed.success) throw new JoinError(t('join.unknownCode'));
  const invite = parsed.data;
  if (invite.usedAt) throw new JoinError(t('join.usedCode'));
  if (invite.expiresAt.toMillis() < Date.now()) throw new JoinError(t('join.expiredCode'));
  if (households.some((h) => h.id === invite.householdId)) {
    throw new JoinError(t('join.alreadyMember'));
  }

  const batch = writeBatch(db);
  batch.update(householdRef(invite.householdId), { memberUids: arrayUnion(uid), inviteCode: code });
  batch.update(inviteRef(code), { usedAt: Timestamp.now() });
  try {
    await batch.commit();
  } catch {
    throw new JoinError(t('join.rejected'));
  }

  return invite.householdId;
}

/**
 * Leaves the household. The last member deletes it by doing so: it is marked as deleted, and a Cloud
 * Function removes it with everything in it.
 */
export function leaveHousehold(household: WithId<Household>, uid: string): void {
  const isLastMember = household.memberUids.length <= 1;
  fireAndForget(
    updateDoc(householdRef(household.id), {
      memberUids: arrayRemove(uid),
      adminUids: arrayRemove(uid),
      ...(isLastMember ? { deletedAt: Timestamp.now() } : {}),
    }),
  );
}
