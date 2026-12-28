import AsyncStorage from '@react-native-async-storage/async-storage';
import { onAuthStateChanged, type User } from '@react-native-firebase/auth';
import {
  collection,
  getDocsFromCache,
  getDocsFromServer,
  query,
  waitForPendingWrites,
  where,
  type Query,
} from '@react-native-firebase/firestore';
import type { z } from 'zod';
import { Household, Person, type WithId } from '../../schema';
import { activeHouseholdKey } from '../core/deviceStorage';
import { auth, db } from '../core/firebase';
import { householdCollection, type CollectionName } from '../core/paths';
import { openHouseholds, pickHousehold } from '../lib/households';
import { AssistantError } from './error';

/**
 * `open`: only entries that are not checked off. `cached`: what is on the device, for data that rarely changes. The
 * server is only asked if there is nothing.
 */
type Scope = 'open' | 'cached';

/** The active household outside of the UI, where `SessionProvider` and the `use...` hooks are not available. */
export interface AssistantHousehold {
  household: WithId<Household>;
  me: WithId<Person>;
  /** Whether the user has other households, too. */
  severalHouseholds: boolean;
  /** All valid documents of a collection of the household, or only some of them, see `Scope`. */
  read: <T>(name: CollectionName, schema: z.ZodType<T>, scope?: Scope) => Promise<WithId<T>[]>;
}

const SERVER_TIMEOUT_MS = 4_000;
const SYNC_TIMEOUT_MS = 5_000;

function timeout(ms: number): Promise<never> {
  return new Promise((_, reject) => setTimeout(() => reject(new Error('Timed out')), ms));
}

/** Prefers the server, because the cache can be days old. Once that fails, everything comes from the cache. */
function createReader() {
  let offline = false;
  return async <T>(source: Query, schema: z.ZodType<T>, cached = false): Promise<WithId<T>[]> => {
    let snapshot = cached ? await getDocsFromCache(source) : undefined;
    if (!offline && !snapshot?.size) {
      try {
        snapshot = await Promise.race([getDocsFromServer(source), timeout(SERVER_TIMEOUT_MS)]);
      } catch {
        offline = true;
      }
    }
    snapshot ??= await getDocsFromCache(source);
    return snapshot.docs.flatMap((d) => {
      const parsed = schema.safeParse(d.data());
      return parsed.success ? [{ ...parsed.data, id: d.id }] : [];
    });
  };
}

function signedInUser(): Promise<User | null> {
  return new Promise((resolve) => {
    // The first call says whether someone is signed in. It never comes before the subscription is returned.
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      resolve(user);
      setTimeout(() => unsubscribe(), 0);
    });
  });
}

/** `householdId`: another household of the user, as long as they still belong to it. */
export async function openActiveHousehold(moduleId: 'shopping' | 'recipes', householdId?: string): Promise<AssistantHousehold> {
  const user = await signedInUser();
  if (!user) throw new AssistantError('notReady', 'Nobody is signed in to Pudding. The user has to open the app and sign in.');

  const read = createReader();
  const [households, storedId] = await Promise.all([
    read(query(collection(db, 'households'), where('memberUids', 'array-contains', user.uid)), Household),
    AsyncStorage.getItem(activeHouseholdKey(user.uid)).catch(() => null),
  ]);
  const open = openHouseholds(households);
  const household = pickHousehold(open, [householdId, storedId]);
  const people = household ? await read(householdCollection(household.id, 'people'), Person) : [];
  const me = people.find((person) => person.uid === user.uid);
  if (!household || !me) {
    throw new AssistantError('notReady', 'Pudding is not set up yet. The user has to open the app once while online.');
  }
  if (!household.activeModules.includes(moduleId)) {
    throw new AssistantError('notReady', `The ${moduleId} module is turned off for the household "${household.name}".`);
  }
  return {
    household,
    me,
    severalHouseholds: open.length > 1,
    read: (name, schema, scope) => {
      const all = householdCollection(household.id, name);
      return read(scope === 'open' ? query(all, where('checkedAt', '==', null)) : all, schema, scope === 'cached');
    },
  };
}

/**
 * Gives writes time to reach the server, because Android may stop the app right after the answer.
 * Offline they stay in the local queue and sync the next time the app runs.
 */
export async function syncWrites(): Promise<void> {
  await Promise.race([waitForPendingWrites(db), timeout(SYNC_TIMEOUT_MS)]).catch(() => undefined);
}
