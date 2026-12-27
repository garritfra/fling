import {
  Timestamp,
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  getDocFromServer,
  getDocsFromCache,
  getDocsFromServer,
  limit,
  query,
  setDoc,
  updateDoc,
  waitForPendingWrites,
  where,
  writeBatch,
} from '@react-native-firebase/firestore';
import { Invite, type Household, type Person, type WithId } from '../../schema';
import { seedNewHousehold } from './seed';
import { t, type TranslationKey } from '../i18n/core';
import { adminsOf } from '../lib/households';
import { serverErrorText, serverProblem } from '../lib/serverErrors';
import type { Undo } from '../lib/undo';
import { commitInBatches, db, fireAndForget, withTimeout, writeAll, type Batch } from './firebase';
import { newLinkToken } from './linkToken';
import { contentCollections, householdCollection, householdRef, inviteRef } from './paths';
import { useQuery } from './useQuery';

const defaultModules = ['shopping', 'mealplan', 'recipes'];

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
export async function canOpenHousehold(householdId: string, uid: string): Promise<{ canOpen: boolean; error?: unknown }> {
  const people = householdCollection(householdId, 'people');
  try {
    const cached = await getDocsFromCache(people);
    if (cached.docs.some((person) => person.data().uid === uid)) return { canOpen: true };
  } catch {
    // Nothing cached: the server decides.
  }
  try {
    await getDocsFromServer(people);
    return { canOpen: true };
  } catch (error) {
    return { canOpen: false, error };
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
/** A short code could be guessed, so it does not last long. A link cannot. */
const CODE_VALIDITY_HOURS = 4;
export const INVITE_VALIDITY_DAYS = 7;

const inHours = (hours: number) => Timestamp.fromMillis(Date.now() + hours * 3600_000);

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

/**
 * Creates an invitation: a link to send or scan and a short code to read out. Requires a connection (confirmed by the
 * server). Returns the invitation of the link, the code is its `pair`.
 */
export async function createInvite(household: WithId<Household>, uid: string, inviterName: string): Promise<WithId<Invite>> {
  const token = newLinkToken();
  const code = randomCode();
  const base = { householdId: household.id, createdBy: uid };
  const invite: Invite = {
    ...base,
    expiresAt: inHours(INVITE_VALIDITY_DAYS * 24),
    pair: code,
    householdName: household.name.slice(0, 200),
    inviterName: inviterName.slice(0, 200),
  };
  await commitInBatches([
    (batch) => void batch.set(inviteRef(token), invite),
    (batch) => void batch.set(inviteRef(code), { ...base, expiresAt: inHours(CODE_VALIDITY_HOURS), pair: token }),
  ]);
  return { ...invite, id: token };
}

/** The short code of a link, as long as it can be used. */
export function inviteCode(invite: WithId<Invite>, invites: WithId<Invite>[], now: number): WithId<Invite> | undefined {
  return invites.find((other) => other.id === invite.pair && !other.usedAt && other.expiresAt.toMillis() > now);
}

/**
 * The invitations the user created, for all their households, including used and expired ones (see
 * `openInvites`). The security rules only allow listing one's own.
 */
export function useOwnInvites(uid: string) {
  return useQuery(`invites:${uid}`, () => query(collection(db, 'invites'), where('createdBy', '==', uid)), Invite);
}

/**
 * Withdraws an invitation, e.g. because it went to the wrong person. Undoing brings back the same link, and the short
 * `code` as long as it is valid.
 */
export function revokeInvite(invite: WithId<Invite>, code?: WithId<Invite>): Undo {
  writeAll([invite.id, invite.pair].flatMap((id) => (id ? [(batch: Batch) => void batch.delete(inviteRef(id))] : [])));
  return () =>
    writeAll(
      [invite, code].flatMap((deleted) => {
        // The security rules reject expired invitations, and with them the whole batch.
        if (!deleted || deleted.expiresAt.toMillis() <= Date.now()) return [];
        const { id, ...data } = deleted;
        return [(batch: Batch) => void batch.set(inviteRef(id), data)];
      }),
    );
}

/** `failed`: it could not be read, `error` says why. */
export type InviteProblem = 'failed' | 'unknown' | 'used' | 'expired';

/** Reads an invitation, also before signing in if it is a link. Opening it does not use it up. */
export async function loadInvite(id: string): Promise<{ invite?: WithId<Invite>; problem?: InviteProblem; error?: unknown }> {
  let snapshot;
  try {
    snapshot = await getDocFromServer(inviteRef(id));
  } catch (error) {
    return { problem: 'failed', error };
  }
  const parsed = Invite.safeParse(snapshot.data());
  if (!snapshot.exists() || !parsed.success) return { problem: 'unknown' };
  const invite = { ...parsed.data, id };
  if (invite.usedAt) return { invite, problem: 'used' };
  if (invite.expiresAt.toMillis() < Date.now()) return { invite, problem: 'expired' };
  return { invite };
}

const problemKeys = {
  unknown: 'join.unknownCode',
  used: 'join.usedCode',
  expired: 'join.expiredCode',
} as const satisfies Record<Exclude<InviteProblem, 'failed'>, TranslationKey>;

/** The message is shown to the user and is already translated. */
export class JoinError extends Error {}

/**
 * Joins the household of the invitation (its code or the token of its link) and returns its id. The existing households
 * (`households`) are kept.
 */
export async function joinHousehold(id: string, uid: string, households: WithId<Household>[]): Promise<string> {
  const { invite, problem, error } = await loadInvite(id);
  if (problem === 'failed') throw new JoinError(serverErrorText(error));
  if (problem || !invite) throw new JoinError(t(problemKeys[problem ?? 'unknown']));
  if (households.some((h) => h.id === invite.householdId)) {
    throw new JoinError(t('join.alreadyMember'));
  }

  const usedAt = Timestamp.now();
  const batch = writeBatch(db);
  batch.update(householdRef(invite.householdId), { memberUids: arrayUnion(uid), inviteCode: id });
  batch.update(inviteRef(id), { usedAt });
  try {
    await batch.commit();
  } catch (commitError) {
    // The security rules check the invitation once more, e.g. whether the person who sent it is still a member.
    const denied = serverProblem(commitError) === 'denied';
    throw new JoinError(denied ? t('join.rejected') : serverErrorText(commitError));
  }
  // Not in the batch: it may be withdrawn or used already, which must not keep anyone from joining.
  if (invite.pair) fireAndForget(updateDoc(inviteRef(invite.pair), { usedAt }));

  return invite.householdId;
}

const EMPTY_TIMEOUT_MS = 5_000;

/** Whether nothing was added to the household yet. `false` as well if the server cannot confirm that. */
export async function isEmptyHousehold(householdId: string): Promise<boolean> {
  async function check() {
    // The server only knows what was sent already.
    await waitForPendingWrites(db);
    const contents = await Promise.all(
      contentCollections.map((name) => getDocsFromServer(query(householdCollection(householdId, name), limit(1)))),
    );
    return contents.every((snapshot) => snapshot.empty);
  }
  try {
    return await withTimeout(check(), EMPTY_TIMEOUT_MS);
  } catch {
    return false;
  }
}

/**
 * What changes in a household when someone leaves it. The last member deletes it by doing so: it is marked as
 * deleted, and a Cloud Function removes it with everything in it.
 */
export function withoutMember({ memberUids }: Pick<Household, 'memberUids'>, uid: string) {
  return {
    memberUids: arrayRemove(uid),
    adminUids: arrayRemove(uid),
    ...(memberUids.length <= 1 ? { deletedAt: Timestamp.now() } : {}),
  };
}

export function leaveHousehold(household: WithId<Household>, uid: string): void {
  fireAndForget(updateDoc(householdRef(household.id), withoutMember(household, uid)));
}
