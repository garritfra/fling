import {
  EmailAuthProvider,
  GoogleAuthProvider,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from '@react-native-firebase/auth';
import { currentLanguage } from '../i18n/core';
import { unregisterDevice } from './devices';
import { auth } from './firebase';
import { setAuthLanguage } from './firebaseApp';
import { forgetGoogleAccount, reauthenticateWithGoogle } from './google';

export { forgetGoogleAccount, signInWithGoogle } from './google';

/** For accounts from the previous Flutter app. New accounts are only created with Google. */
export async function signInWithEmail(email: string, password: string): Promise<void> {
  await signInWithEmailAndPassword(auth, email.trim(), password);
}

/** Sends a link to set a new password. Does not reveal whether there is an account for the address. */
export async function resetPassword(email: string): Promise<void> {
  await setAuthLanguage(currentLanguage());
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
  if (!needsPassword(user)) return reauthenticateWithGoogle(user);
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email ?? '', password));
  return true;
}

export async function signOut(): Promise<void> {
  await unregisterDevice();
  await forgetGoogleAccount();
  await firebaseSignOut(auth);
}
