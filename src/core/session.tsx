import { onAuthStateChanged, reload, type User } from '@react-native-firebase/auth';
import { collection, query, where } from '@react-native-firebase/firestore';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Household, Person, type WithId } from '../../schema';
import { isDeletingAccount } from './account';
import { auth, db } from './firebase';
import { migrateHouseholdToLabels } from './seed';
import { needsEmailVerification } from '../lib/emailVerification';
import { openHouseholds, pickHousehold } from '../lib/households';
import {
  needsNewHousehold,
  noKnownHouseholds,
  sessionStatus,
  wasRemoved,
  withHouseholds,
  type KnownHouseholds,
  type SessionStatus,
} from '../lib/session';
import { activeHouseholdKey, useDeviceValue } from './deviceStorage';
import { createHousehold } from './household';
import { householdCollection } from './paths';
import { t } from '../i18n/core';
import { useQuery } from './useQuery';
import { notify } from '../ui/confirm';

interface SessionValue {
  status: SessionStatus;
  user: User | null;
  /**
   * Fetches the account again: Firebase does not report when the email address is confirmed or when a guest gets an
   * account.
   */
  refreshUser: () => Promise<User | null>;
  /** All households of the user, oldest first. */
  households: WithId<Household>[];
  /** The active household. Each device remembers its own choice. */
  household?: WithId<Household>;
  setActiveHousehold: (householdId: string) => void;
  people: WithId<Person>[];
  /** The person of the signed-in user in the active household. */
  me?: WithId<Person>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [anonymous, setAnonymous] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [authReady, setAuthReady] = useState(false);

  // Kept apart from the user: in the browser, Firebase changes the user in place, which React does not notice.
  const showUser = useCallback((u: User | null) => {
    setUser(u);
    setAnonymous(!!u?.isAnonymous);
    setNeedsVerification(!!u && needsEmailVerification(u));
  }, []);

  useEffect(
    () =>
      onAuthStateChanged(auth, (u) => {
        showUser(u);
        setAuthReady(true);
      }),
    [showUser],
  );

  const refreshUser = useCallback(async () => {
    if (auth.currentUser) await reload(auth.currentUser);
    showUser(auth.currentUser);
    return auth.currentUser;
  }, [showUser]);

  const uid = user?.uid;
  /** A guest without an account belongs to no household. */
  const memberUid = anonymous ? undefined : uid;
  const memberships = useQuery(
    `households:${memberUid}`,
    () => (memberUid ? query(collection(db, 'households'), where('memberUids', 'array-contains', memberUid)) : null),
    Household,
    true,
  );
  const households = useMemo(() => openHouseholds(memberships.data), [memberships.data]);

  const [storedId, setActiveHousehold] = useDeviceValue(activeHouseholdKey(uid));
  // A household that was just created or joined may still be missing from the query. Until it
  // arrives, the previous one stays active.
  const [shownId, setShownId] = useState<string>();
  const household = storedId === undefined ? undefined : pickHousehold(households, [storedId, shownId]);
  if (household && household.id !== shownId) setShownId(household.id);

  const known = useRef<(KnownHouseholds & { uid: string }) | null>(null);
  useEffect(() => {
    if (!user) {
      known.current = null;
      return;
    }
    const { uid } = user;
    if (anonymous || needsVerification || storedId === undefined || isDeletingAccount(uid)) return;
    const before = known.current?.uid === uid ? known.current : noKnownHouseholds;
    known.current = { uid, ...withHouseholds(before, households) };
    const state = { households, loaded: memberships.loaded, fromCache: memberships.fromCache };
    if (!needsNewHousehold(known.current, storedId, state)) return;
    const createdId = createHousehold(uid, user.displayName?.split(' ')[0] || t('whoAmI.me'));
    known.current = { ...known.current, createdId };
    setActiveHousehold(createdId);
  }, [user, anonymous, needsVerification, memberships.loaded, memberships.fromCache, households, storedId, setActiveHousehold]);

  // Removed from the active household: say so, otherwise the app would switch without a reason.
  const lastActive = useRef<{ uid: string; household: WithId<Household> } | null>(null);
  useEffect(() => {
    if (!memberUid || isDeletingAccount(memberUid)) {
      lastActive.current = null;
      return;
    }
    if (storedId === undefined || !memberships.loaded || memberships.fromCache) return;
    const last = lastActive.current;
    if (last?.uid === memberUid && wasRemoved(last.household.id, storedId, memberships.data)) {
      notify(t('household.removedTitle'), t('household.removedText', { name: last.household.name }));
      if (household) setActiveHousehold(household.id);
    }
    lastActive.current = household ? { uid: memberUid, household } : null;
  }, [memberUid, storedId, memberships, household, setActiveHousehold]);

  // Migrates households from before labels existed, once the server has confirmed their state.
  const migrating = useRef<string | null>(null);
  const needsLabels = !!household && !household.labelsSeeded && !memberships.fromCache;
  const householdId = household?.id;
  useEffect(() => {
    if (!householdId || !needsLabels || migrating.current === householdId) return;
    migrating.current = householdId;
    migrateHouseholdToLabels(householdId).catch((error) => {
      console.warn('Migration to labels failed', error);
      migrating.current = null;
    });
  }, [householdId, needsLabels]);

  const hid = household?.id;
  const people = usePeople(hid);
  const me = people.data.find((p) => p.uid === uid);

  const status = sessionStatus({
    authReady,
    signedIn: !!user,
    anonymous,
    needsVerification,
    hasHousehold: !!household,
    people,
    hasPerson: !!me,
  });

  const value = useMemo(
    () => ({ status, user, refreshUser, households, household, setActiveHousehold, people: people.data, me }),
    [status, user, refreshUser, households, household, setActiveHousehold, people.data, me],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function usePeople(householdId: string | undefined) {
  return useQuery(`people:${householdId}`, () => (householdId ? householdCollection(householdId, 'people') : null), Person, true);
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession outside of SessionProvider');
  return value;
}

interface ReadySession {
  user: User;
  households: WithId<Household>[];
  household: WithId<Household>;
  setActiveHousehold: (householdId: string) => void;
  me: WithId<Person>;
  people: WithId<Person>[];
}

/**
 * For screens that are only reachable in status `ready`. During a switch (e.g. joining another
 * household) a screen can render once more before the route guards remove it. In that case the
 * last complete state applies.
 */
export function useReadySession(): ReadySession {
  const { user, households, household, setActiveHousehold, me, people } = useSession();
  const [last, setLast] = useState<ReadySession | null>(null);
  const current = useMemo(
    () => (user && household && me ? { user, households, household, setActiveHousehold, me, people } : null),
    [user, households, household, setActiveHousehold, me, people],
  );
  // Derived state: update while rendering instead of in an effect.
  if (current && current !== last) setLast(current);
  const value = current ?? last;
  if (!value) throw new Error('Session is not ready');
  return value;
}
