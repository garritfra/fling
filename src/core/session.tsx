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
import { useQuery } from './useQuery';

export type SessionStatus = 'loading' | 'signedOut' | 'needsPerson' | 'ready';

interface SessionValue {
  status: SessionStatus;
  user: User | null;
  /** Alle Haushalte des Nutzers, der älteste zuerst. */
  households: WithId<Household>[];
  /** Der aktive Haushalt. Welcher das ist, merkt sich jedes Gerät. */
  household?: WithId<Household>;
  setActiveHousehold: (householdId: string) => void;
  people: WithId<Person>[];
  /** Die Person des angemeldeten Nutzers im aktiven Haushalt. */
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
  // Ein gerade angelegter oder beigetretener Haushalt kann noch in der Abfrage fehlen. Bis er da ist,
  // bleibt der bisherige aktiv.
  const [shownId, setShownId] = useState<string>();
  const household = storedId === undefined ? undefined : pickHousehold(households, [storedId, shownId]);
  if (household && household.id !== shownId) setShownId(household.id);

  // Erster Login: Erst wenn der Server bestätigt, dass es keinen Haushalt gibt, wird einer angelegt.
  // (Ein leerer Cache-Snapshot heißt nur „noch nichts geladen“.)
  const creating = useRef<string | null>(null);
  useEffect(() => {
    if (!user) return;
    // Wer schon einen hatte, bekommt keinen neuen: Beim Beitritt kann die Abfrage kurz leer sein.
    if (households.length > 0) creating.current = user.uid;
    if (!memberships.loaded || memberships.fromCache || creating.current === user.uid) return;
    creating.current = user.uid;
    createHousehold(user.uid, user.displayName?.split(' ')[0] || 'Ich');
  }, [user, memberships.loaded, memberships.fromCache, households.length]);

  // Haushalte aus der Zeit vor den Labels einmalig umstellen – erst, wenn der Server den Stand bestätigt.
  const migrating = useRef<string | null>(null);
  const needsLabels = !!household && !household.labelsSeeded && !memberships.fromCache;
  const householdId = household?.id;
  useEffect(() => {
    if (!householdId || !needsLabels || migrating.current === householdId) return;
    migrating.current = householdId;
    migrateHouseholdToLabels(householdId).catch((error) => {
      console.warn('Umstellung auf Labels fehlgeschlagen', error);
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
  // Person fehlt erst dann wirklich, wenn der Server das bestätigt hat.
  else status = people.fromCache ? 'loading' : 'needsPerson';

  const value = useMemo(
    () => ({ status, user, households, household, setActiveHousehold, people: people.data, me }),
    [status, user, households, household, setActiveHousehold, people.data, me],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession außerhalb von SessionProvider');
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
 * Für Screens, die nur im Status `ready` erreichbar sind. Während eines Wechsels (z. B. Beitritt
 * zu einem anderen Haushalt) kann ein Screen noch einmal rendern, bevor die Routen-Guards ihn
 * entfernen – dann gilt der letzte vollständige Stand.
 */
export function useReadySession(): ReadySession {
  const { user, households, household, setActiveHousehold, me, people } = useSession();
  const [last, setLast] = useState<ReadySession | null>(null);
  const current = useMemo(
    () => (user && household && me ? { user, households, household, setActiveHousehold, me, people } : null),
    [user, households, household, setActiveHousehold, me, people],
  );
  // Abgeleiteter State: beim Rendern aktualisieren statt in einem Effect.
  if (current && current !== last) setLast(current);
  const value = current ?? last;
  if (!value) throw new Error('Session ist nicht bereit');
  return value;
}
