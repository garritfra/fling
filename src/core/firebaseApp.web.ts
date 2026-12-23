import Constants from 'expo-constants';
import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore';

/**
 * In the browser, the Firebase JS SDK takes the place of react-native-firebase: metro.config.js swaps the
 * imports everywhere else, only the setup differs.
 */
const app = initializeApp(Constants.expoConfig?.extra?.firebase);

export const auth = getAuth(app);
export const db = initializeFirestore(app, {
  ignoreUndefinedProperties: true,
  // Unlike on Android, offline persistence is off by default. The app may be open in several tabs.
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

export async function setAuthLanguage(language: string): Promise<void> {
  auth.languageCode = language;
}
