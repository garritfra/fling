import {
  arrayRemove,
  arrayUnion,
  collection,
  collectionGroup,
  deleteField,
  doc,
  getDocFromServer,
  getDocsFromServer,
  query,
  updateDoc,
  where,
  type DocumentReference,
} from '@react-native-firebase/firestore';
import { useEffect } from 'react';
import { Checklist, ListLink, type ListGuest, type ListShare, type WithId } from '../../../schema';
import { auth, commitInBatches, db, fireAndForget, writeAll, type Batch } from '../../core/firebase';
import { newLinkToken } from '../../core/linkToken';
import { householdCollection, listLinkRef } from '../../core/paths';
import { rememberLink } from '../../core/pendingLink';
import { usePeople, useReadySession } from '../../core/session';
import { useQuery } from '../../core/useQuery';
import { webOrigin } from '../../core/webOrigin';
import { listLinkPath } from '../../lib/links';
import { serverProblem } from '../../lib/serverErrors';
import type { Undo } from '../../lib/undo';
import { isShared, memberNames, returningGuests, sameNames, type SharedList } from './sharing';

/**
 * Sharing a list by link with people outside of the household. The list stays where it is; whoever joins is entered in
 * its `share`, which the security rules go by. The page of the link comes from the Cloud Functions, see
 * functions/src/pages.
 */

const listRef = (householdId: string, listId: string) => doc(householdCollection(householdId, 'checklists'), listId);

export const listLink = (token: string) => webOrigin + listLinkPath(token);

const sharedListsQuery = (uid: string) =>
  query(collectionGroup(db, 'checklists'), where('share.guestUids', 'array-contains', uid));

/** The lists that others share with the user. */
export function useSharedLists(uid: string | undefined) {
  const { data, ...state } = useQuery(`sharedLists:${uid}`, () => (uid ? sharedListsQuery(uid) : null), Checklist, true);
  return { ...state, data: data as SharedList[] };
}

// ---------------------------------------------------------------------------
// For the household
// ---------------------------------------------------------------------------

/** What the link says about the list. A Cloud Function keeps it up to date. */
function describing(householdId: string, list: WithId<Checklist>, share: ListShare, link: string): (batch: Batch) => void {
  const description: ListLink = {
    householdId,
    checklistId: list.id,
    listName: list.name.slice(0, 500),
    inviterName: (share.members[share.sharedBy] ?? '?').slice(0, 200),
    guests: returningGuests(share),
  };
  return (batch) => void batch.set(listLinkRef(link), description);
}

/**
 * Creates a link to join the list, a new one every time: those who were removed may still have the old one. Requires a
 * connection, because the link must work as soon as it is sent.
 */
export async function createListLink(
  householdId: string,
  list: WithId<Checklist>,
  personId: string,
  members: Record<string, string>,
): Promise<string> {
  const link = newLinkToken();
  const share: ListShare = { guests: {}, guestUids: [], ...list.share, householdId, sharedBy: personId, members, link };
  const changes = list.share
    ? { 'share.link': link, 'share.sharedBy': personId, 'share.members': members }
    : { share };
  await commitInBatches([
    (batch) => void batch.update(listRef(householdId, list.id), changes),
    describing(householdId, list, share, link),
  ]);
  return link;
}

/** Nobody else can join. Those who have joined stay. */
export function turnOffLink(householdId: string, listId: string): void {
  fireAndForget(updateDoc(listRef(householdId, listId), { 'share.link': deleteField() }));
}

/** Takes away the access of guests. The link goes with it, otherwise they could come back right away. */
export function removeGuests(householdId: string, list: SharedList, uids: string[]): Undo {
  const ref = listRef(householdId, list.id);
  const { link } = list.share;
  const access = (change: typeof arrayUnion) => (uids.length > 0 ? { 'share.guestUids': change(...uids) } : {});
  fireAndForget(updateDoc(ref, { ...access(arrayRemove), 'share.link': deleteField() }));
  return () =>
    writeAll([
      (batch) => void batch.update(ref, { ...access(arrayUnion), ...(link ? { 'share.link': link } : {}) }),
      ...(link ? [describing(householdId, list, list.share, link)] : []),
    ]);
}

/** Brings back the link of a list that was deleted and restored. */
export function restoreListLink(householdId: string, list: WithId<Checklist>): void {
  if (list.share?.link) writeAll([describing(householdId, list, list.share, list.share.link)]);
}

/** Guests cannot read who is in the household, so the names on its shared lists have to follow. */
export function useMemberNames(lists: WithId<Checklist>[]): void {
  const { household } = useReadySession();
  const people = usePeople(household.id);
  useEffect(() => {
    if (!people.loaded || people.fromCache) return;
    const members = memberNames(household, people.data);
    const outdated = lists.filter((list) => isShared(list) && !sameNames(list.share.members, members));
    writeAll(outdated.map((list) => (batch) => void batch.update(listRef(household.id, list.id), { 'share.members': members })));
  }, [lists, household, people]);
}

// ---------------------------------------------------------------------------
// For the guests
// ---------------------------------------------------------------------------

export type LoadedListLink = { token: string; link?: WithId<ListLink>; problem?: 'gone' | 'failed'; error?: unknown };

/** Reads where a link leads, also without being signed in. `failed`: it could not be read, `error` says why. */
export async function loadListLink(token: string): Promise<LoadedListLink> {
  try {
    const parsed = ListLink.safeParse((await getDocFromServer(listLinkRef(token))).data());
    return parsed.success ? { token, link: { ...parsed.data, id: token } } : { token, problem: 'gone' };
  } catch (error) {
    // The security rules reject links that no longer work.
    return serverProblem(error) === 'denied' ? { token, problem: 'gone' } : { token, problem: 'failed', error };
  }
}

const joining = (ref: DocumentReference, uid: string, guest: ListGuest) => (batch: Batch) =>
  void batch.update(ref, { [`share.guests.${uid}`]: guest, 'share.guestUids': arrayUnion(uid) });

/** `returningId`: the guest they already are on this list, on another device. */
export async function joinList(
  link: WithId<ListLink>,
  uid: string,
  { name, account, returningId = uid }: { name: string; account: boolean; returningId?: string },
): Promise<void> {
  const guest: ListGuest = { id: returningId, name: name.slice(0, 100), account, link: link.id };
  await commitInBatches([joining(listRef(link.householdId, link.checklistId), uid, guest)]);
}

/** Leaves the list, also on the device on which the guest joined first. The name stays with the entries. */
export function leaveList(list: SharedList, uid: string): Promise<void> {
  const own = [uid, list.share.guests[uid]?.id ?? uid];
  return commitInBatches([
    (batch) => void batch.update(listRef(list.share.householdId, list.id), { 'share.guestUids': arrayRemove(...own) }),
  ]);
}

/** When deleting the account: the name goes as well. */
export async function leaveSharedLists(uid: string): Promise<void> {
  const lists = await getDocsFromServer(sharedListsQuery(uid));
  await commitInBatches(
    lists.docs.map((list) => (batch: Batch) => {
      const id: string = list.data().share?.guests?.[uid]?.id ?? uid;
      batch.update(list.ref, {
        'share.guestUids': arrayRemove(uid, id),
        [`share.guests.${uid}`]: deleteField(),
        [`share.guests.${id}`]: deleteField(),
      });
    }),
  );
}

interface Place {
  ref: DocumentReference;
  id: string;
  householdId: string;
  from: string;
  guest: ListGuest;
  /** Lets another account take over the place, also if the link is turned off. */
  key: string;
}

async function handOver(uid: string): Promise<Place[]> {
  const lists = await getDocsFromServer(sharedListsQuery(uid));
  const key = newLinkToken();
  await commitInBatches(lists.docs.map((list) => (batch: Batch) => void batch.update(list.ref, { [`share.guests.${uid}.handover`]: key })));
  return lists.docs.map((list) => {
    const { householdId, guests } = list.data().share as ListShare;
    return { ref: list.ref as DocumentReference, id: list.id, householdId, from: uid, guest: guests[uid], key };
  });
}

async function takeOver(places: Place[]): Promise<void> {
  const user = auth.currentUser;
  // Signing in did not work or was cancelled.
  if (!user || user.isAnonymous) return;
  const households = await getDocsFromServer(query(collection(db, 'households'), where('memberUids', 'array-contains', user.uid)));
  const own = new Set(households.docs.map((household) => household.id));
  for (const { ref, householdId, from, guest, key } of places) {
    const { id, name, link } = guest;
    // One's own household: nobody is a guest there.
    if (own.has(householdId)) continue;
    await commitInBatches([
      from === user.uid
        ? (batch) =>
            void batch.update(ref, { [`share.guests.${from}.account`]: true, [`share.guests.${from}.handover`]: deleteField() })
        : joining(ref, user.uid, { id, name, link, account: true, from, key }),
    ]);
  }
}

/**
 * Signs in or registers. A guest without an account takes their lists and entries along, even into an account that
 * already exists, and then gets back to their list. `onMoveFailed`: signed in, but without the lists.
 */
export async function signInWithLists(
  signIn: () => Promise<unknown>,
  refreshUser: () => Promise<unknown>,
  onMoveFailed: () => void,
): Promise<void> {
  const guest = auth.currentUser;
  if (!guest?.isAnonymous) {
    await signIn();
    return;
  }
  const places = await handOver(guest.uid);
  try {
    await signIn();
  } finally {
    // Also if only the confirmation email failed: the account exists by then.
    await takeOver(places).catch((error) => {
      console.warn('Could not take the lists along', error);
      onMoveFailed();
    });
    if (auth.currentUser && !auth.currentUser.isAnonymous) {
      await refreshUser();
      if (places.length > 0) rememberLink({ type: 'list', id: places[0].id });
    }
  }
}
