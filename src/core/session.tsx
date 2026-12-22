import { onAuthStateChanged, type User } from '@react-native-firebase/auth';
import { collection, query, where } from '@react-native-firebase/firestore';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Household, Person, type WithId } from '../../schema';
import { auth, db } from './firebase';
import { migrateHouseholdToLabels } from '../catalog/seed';
import { openHouseholds, pickHousehold } from '../lib/households';
import { useDeviceValue } from './deviceStorage';
import { createHousehold } from './household';
import { householdCollection } from './paths';
import { t } from '../i18n/core';
import { useQuery } from './useQuery';

export type SessionStatus = 'loading' | 'signedOut' | 'needsPerson' | 'ready';

interface SessionValue {
  status: SessionStatus;
  user: User | null;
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
  const [authReady, setAuthReady] = useState(false);

  useEffect(
    () =>
      onAuthStateChanged(auth, (u) => {
        setUser(u);
        setAuthReady(true);
      }),
    [],
  );

  const uid = user?.uid;
  const memberships = useQuery(
    `households:${uid}`,
    () => (uid ? query(collection(db, 'households'), where('memberUids', 'array-contains', uid)) : null),
    Household,
  );
  const households = useMemo(() => openHouseholds(memberships.data), [memberships.data]);

  const [storedId, setActiveHousehold] = useDeviceValue(`fling:household:${uid}`);
  // A household that was just created or joined may still be missing from the query. Until it
  // arrives, the previous one stays active.
  const [shownId, setShownId] = useState<string>();
  const household = storedId === undefined ? undefined : pickHousehold(households, [storedId, shownId]);
  if (household && household.id !== shownId) setShownId(household.id);

  // First sign-in: a household is only created once the server confirms that there is none.
  // (An empty cache snapshot only means "nothing loaded yet".)
  const creating = useRef<string | null>(null);
  useEffect(() => {
    if (!user) {
      creating.current = null;
      return;
    }
    // Users who already had one do not get a new one: the query can be empty briefly while joining.
    if (households.length > 0) creating.current = user.uid;
    if (!memberships.loaded || memberships.fromCache || creating.current === user.uid) return;
    creating.current = user.uid;
    createHousehold(user.uid, user.displayName?.split(' ')[0] || t('whoAmI.me'));
  }, [user, memberships.loaded, memberships.fromCache, households.length]);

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
  const people = useQuery(`people:${hid}`, () => (hid ? householdCollection(hid, 'people') : null), Person);
  const me = people.data.find((p) => p.uid === uid);

  let status: SessionStatus;
  if (!authReady) status = 'loading';
  else if (!user) status = 'signedOut';
  else if (!household || !people.loaded) status = 'loading';
  else if (me) status = 'ready';
  // A person is only really missing once the server has confirmed it.
  else status = people.fromCache ? 'loading' : 'needsPerson';

  const value = useMemo(
    () => ({ status, user, households, household, setActiveHousehold, people: people.data, me }),
    [status, user, households, household, setActiveHousehold, people.data, me],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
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
