import { GoogleSignin } from '@react-native-google-signin/google-signin';
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  setLanguageCode,
  signInWithCredential,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from '@react-native-firebase/auth';
import Constants from 'expo-constants';
import { currentLanguage } from '../i18n/core';
import { unregisterDevice } from './devices';
import { auth } from './firebase';

// The web client id comes from google-services.json (see app.config.ts).
GoogleSignin.configure({
  webClientId: Constants.expoConfig?.extra?.googleWebClientId,
});

/** Returns `null` if the user cancels the dialog. */
async function googleCredential() {
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  const response = await GoogleSignin.signIn();
  return response.type === 'success' ? GoogleAuthProvider.credential(response.data.idToken) : null;
}

/** Returns false if the user cancels the dialog. */
export async function signInWithGoogle(): Promise<boolean> {
  const credential = await googleCredential();
  if (!credential) return false;
  await signInWithCredential(auth, credential);
  return true;
}

/** For accounts from the previous Flutter app. New accounts are only created with Google. */
export async function signInWithEmail(email: string, password: string): Promise<void> {
  await signInWithEmailAndPassword(auth, email.trim(), password);
}

/** Sends a link to set a new password. Does not reveal whether there is an account for the address. */
export async function resetPassword(email: string): Promise<void> {
  await setLanguageCode(auth, currentLanguage());
  try {
    await sendPasswordResetEmail(auth, email.trim());
  } catch (error) {
    if ((error as { code?: string }).code !== 'auth/user-not-found') throw error;
  }
}

/** Accounts without Google are confirmed with their password. */
export function needsPassword(user: User): boolean {
  return !user.providerData.some((provider) => provider.providerId === GoogleAuthProvider.PROVIDER_ID);
}

/** Has the user confirm who they are. Returns false if they cancel the Google dialog. */
export async function reauthenticate(user: User, password: string): Promise<boolean> {
  const credential = needsPassword(user)
    ? EmailAuthProvider.credential(user.email ?? '', password)
    : await googleCredential();
  if (!credential) return false;
  await reauthenticateWithCredential(user, credential);
  return true;
}

/** The next Google sign-in asks which account to use. */
export async function forgetGoogleAccount(): Promise<void> {
  await GoogleSignin.signOut();
}

export async function signOut(): Promise<void> {
  await unregisterDevice();
  await forgetGoogleAccount();
  await firebaseSignOut(auth);
}
