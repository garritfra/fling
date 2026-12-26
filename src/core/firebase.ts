import { connectAuthEmulator } from '@react-native-firebase/auth';
import { connectFirestoreEmulator, writeBatch } from '@react-native-firebase/firestore';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { emulatorHost } from '../lib/emulator';
import { NoResponseError } from '../lib/serverErrors';
import { auth, db } from './firebaseApp';

export { auth, db };

// Expo only inlines these variables when they are written out in full.
const host = emulatorHost(Constants.expoConfig?.extra?.variant, {
  useEmulator: process.env.EXPO_PUBLIC_USE_EMULATOR,
  host: process.env.EXPO_PUBLIC_EMULATOR_HOST ?? (Platform.OS === 'web' ? 'localhost' : undefined),
});

/** Whether the app talks to the local Firebase emulators instead of a real project (`npm run start:emulator`). */
export const usesEmulator = host !== null;

/** Host of the emulators, `null` for a real project. */
export const emulatorAddress = host;

if (host !== null) {
  // The warning in the browser would cover the tab bar.
  connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(db, host, 8080);
}

/**
 * Do not await writes in the UI: the promise only resolves after the server confirms and hangs
 * while offline. The local cache and listeners show the change immediately. Errors (e.g. from the
 * security rules) are only logged.
 */
export function fireAndForget(write: Promise<unknown>): void {
  write.catch((error) => console.warn('Firestore write failed', error));
}

const BATCH_SIZE = 400;
const COMMIT_TIMEOUT_MS = 20_000;

export type Batch = ReturnType<typeof writeBatch>;

/** Any number of writes without awaiting them, e.g. for a selection. Firestore limits the size of a single batch. */
export function writeAll(writes: ((batch: Batch) => void)[]): void {
  for (let i = 0; i < writes.length; i += BATCH_SIZE) {
    const batch = writeBatch(db);
    writes.slice(i, i + BATCH_SIZE).forEach((write) => write(batch));
    fireAndForget(batch.commit());
  }
}

/** For what never resolves offline: gives up after a while. */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => setTimeout(() => reject(new NoResponseError('Timed out')), ms)),
  ]);
}

/**
 * Commits any number of writes in order, split into batches. Resolves once the server has confirmed all of them.
 * After a timeout, the next attempt writes the same again.
 */
export async function commitInBatches(writes: ((batch: Batch) => void)[]): Promise<void> {
  for (let i = 0; i < writes.length; i += BATCH_SIZE) {
    const batch = writeBatch(db);
    writes.slice(i, i + BATCH_SIZE).forEach((write) => write(batch));
    await withTimeout(batch.commit(), COMMIT_TIMEOUT_MS);
  }
}
