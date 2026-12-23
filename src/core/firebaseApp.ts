import { getApp } from '@react-native-firebase/app';
import { getAuth, setLanguageCode } from '@react-native-firebase/auth';
import { initializeFirestore } from '@react-native-firebase/firestore';

// Offline persistence is enabled by default in react-native-firebase.
export const auth = getAuth();
export const db = initializeFirestore(getApp(), { ignoreUndefinedProperties: true });

/** The language of the emails that Firebase Auth sends. */
export async function setAuthLanguage(language: string): Promise<void> {
  await setLanguageCode(auth, language);
}
