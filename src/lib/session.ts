import type { Household, WithId } from '../../schema';

/** What the session decides from the state of the account and its households. */

/** `guest`: without an account, only uses lists that were shared by link. */
export type SessionStatus = 'loading' | 'signedOut' | 'guest' | 'needsVerification' | 'needsPerson' | 'ready';

interface Loaded {
  loaded: boolean;
  /** Not confirmed by the server: the cache may be empty although there is something. */
  fromCache: boolean;
}

export function sessionStatus(state: {
  /** Whether it is known if someone is signed in. */
  authReady: boolean;
  signedIn: boolean;
  /** Has no account, only a name on a shared list. */
  anonymous: boolean;
  needsVerification: boolean;
  hasHousehold: boolean;
  people: Loaded;
  /** Whether the user is one of the people in the household. */
  hasPerson: boolean;
}): SessionStatus {
  if (!state.authReady) return 'loading';
  if (!state.signedIn) return 'signedOut';
  if (state.anonymous) return 'guest';
  if (state.needsVerification) return 'needsVerification';
  if (!state.hasHousehold || !state.people.loaded) return 'loading';
  if (state.hasPerson) return 'ready';
  // A person is only really missing once the server has confirmed it.
  return state.people.fromCache ? 'loading' : 'needsPerson';
}

/** The households a user has had since the app was started. */
export interface KnownHouseholds {
  ids: ReadonlySet<string>;
  /** The one created automatically, as long as the server may still reject it. */
  createdId?: string;
}

export const noKnownHouseholds: KnownHouseholds = { ids: new Set() };

export function withHouseholds({ ids, createdId }: KnownHouseholds, households: WithId<Household>[]): KnownHouseholds {
  // With other members it has reached the server, so if it disappears now, the user was removed.
  const confirmed = households.some((h) => h.id === createdId && h.memberUids.length > 1);
  return { ids: new Set([...ids, ...households.map((h) => h.id)]), createdId: confirmed ? undefined : createdId };
}

/**
 * First sign-in, or removed from the only household: a household is only created once the server confirms that there
 * is none.
 */
export function needsNewHousehold(
  { ids, createdId }: KnownHouseholds,
  /** What this device has selected. */
  selectedId: string | null,
  memberships: Loaded & { households: WithId<Household>[] },
): boolean {
  if (memberships.households.length > 0 || !memberships.loaded || memberships.fromCache) return false;
  // The query can be empty briefly while joining: the joined household is selected but not here yet.
  if (ids.size > 0 && selectedId && !ids.has(selectedId)) return false;
  // Do not create another one if the server rejects the household just created.
  return !createdId || selectedId !== createdId;
}

/**
 * Whether someone else removed the user from the household that was active until now. Users who leave on their own have
 * selected another household before. `memberships` must be confirmed by the server.
 */
export function wasRemoved(lastActiveId: string, selectedId: string | null, memberships: { id: string }[]): boolean {
  return (selectedId === null || selectedId === lastActiveId) && !memberships.some((h) => h.id === lastActiveId);
}
