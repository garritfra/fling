import { getApp } from '@react-native-firebase/app';
import { connectAuthEmulator, getAuth } from '@react-native-firebase/auth';
import { connectFirestoreEmulator, initializeFirestore } from '@react-native-firebase/firestore';

// Offline persistence is enabled by default in react-native-firebase.
export const auth = getAuth();
export const db = initializeFirestore(getApp(), { ignoreUndefinedProperties: true });

if (process.env.EXPO_PUBLIC_USE_EMULATOR === 'true') {
  // 10.0.2.2 is the host machine as seen from the Android emulator.
  const host = process.env.EXPO_PUBLIC_EMULATOR_HOST ?? '10.0.2.2';
  connectAuthEmulator(auth, `http://${host}:9099`);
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
