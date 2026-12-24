import { onAuthStateChanged, reload, type User } from '@react-native-firebase/auth';
import { collection, query, where } from '@react-native-firebase/firestore';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Household, Person, type WithId } from '../../schema';
import { isDeletingAccount } from './account';
import { auth, db } from './firebase';
import { migrateHouseholdToLabels } from '../catalog/seed';
import { needsEmailVerification } from '../lib/emailVerification';
import { openHouseholds, pickHousehold } from '../lib/households';
import { activeHouseholdKey, useDeviceValue } from './deviceStorage';
import { createHousehold } from './household';
import { householdCollection } from './paths';
import { t } from '../i18n/core';
import { useQuery } from './useQuery';
import { Alert } from '../ui/messages';

export type SessionStatus = 'loading' | 'signedOut' | 'needsVerification' | 'needsPerson' | 'ready';

interface SessionValue {
  status: SessionStatus;
  user: User | null;
  /** Fetches the account again: Firebase does not report when the email address is confirmed. */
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
  const [needsVerification, setNeedsVerification] = useState(false);
  const [authReady, setAuthReady] = useState(false);

  // Kept apart from the user: in the browser, Firebase changes the user in place, which React does not notice.
  const showUser = useCallback((u: User | null) => {
    setUser(u);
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
  const memberships = useQuery(
    `households:${uid}`,
    () => (uid ? query(collection(db, 'households'), where('memberUids', 'array-contains', uid)) : null),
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

  // First sign-in, or removed from the only household: a household is only created once the server
  // confirms that there is none. (An empty cache snapshot only means "nothing loaded yet".)
  const known = useRef<{ uid: string; ids: Set<string>; createdId?: string } | null>(null);
  useEffect(() => {
    if (!user) {
      known.current = null;
      return;
    }
    if (needsVerification || storedId === undefined || isDeletingAccount(user.uid)) return;
    if (known.current?.uid !== user.uid) known.current = { uid: user.uid, ids: new Set() };
    const { ids } = known.current;
    households.forEach((h) => {
      ids.add(h.id);
      // With other members it has reached the server, so if it disappears now, the user was removed.
      if (h.id === known.current?.createdId && h.memberUids.length > 1) known.current.createdId = undefined;
    });
    if (households.length > 0 || !memberships.loaded || memberships.fromCache) return;
    // The query can be empty briefly while joining: the joined household is selected but not here yet.
    if (ids.size > 0 && storedId && !ids.has(storedId)) return;
    // Do not create another one if the server rejects the household just created.
    if (known.current.createdId && storedId === known.current.createdId) return;
    known.current.createdId = createHousehold(user.uid, user.displayName?.split(' ')[0] || t('whoAmI.me'));
    setActiveHousehold(known.current.createdId);
  }, [user, needsVerification, memberships.loaded, memberships.fromCache, households, storedId, setActiveHousehold]);

  // Removed from the active household: say so, otherwise the app would switch without a reason.
  // Users who leave on their own have selected another household before.
  const lastActive = useRef<{ uid: string; household: WithId<Household> } | null>(null);
  useEffect(() => {
    if (!uid || isDeletingAccount(uid)) {
      lastActive.current = null;
      return;
    }
    if (storedId === undefined || !memberships.loaded || memberships.fromCache) return;
    const last = lastActive.current;
    if (
      last?.uid === uid &&
      (storedId === null || storedId === last.household.id) &&
      !memberships.data.some((h) => h.id === last.household.id)
    ) {
      Alert.alert(t('household.removedTitle'), t('household.removedText', { name: last.household.name }));
      if (household) setActiveHousehold(household.id);
    }
    lastActive.current = household ? { uid, household } : null;
  }, [uid, storedId, memberships, household, setActiveHousehold]);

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

  let status: SessionStatus;
  if (!authReady) status = 'loading';
  else if (!user) status = 'signedOut';
  else if (needsVerification) status = 'needsVerification';
  else if (!household || !people.loaded) status = 'loading';
  else if (me) status = 'ready';
  // A person is only really missing once the server has confirmed it.
  else status = people.fromCache ? 'loading' : 'needsPerson';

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
