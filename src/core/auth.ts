import {
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  GoogleAuthProvider,
  linkWithCredential,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from '@react-native-firebase/auth';
import { currentLanguage } from '../i18n/core';
import { unregisterDevice } from './devices';
import { auth } from './firebase';
import { setAuthLanguage } from './firebaseApp';
import { forgetGoogleAccount, reauthenticateWithGoogle } from './google';

export { forgetGoogleAccount, signInWithGoogle } from './google';

export async function signInWithEmail(email: string, password: string): Promise<void> {
  await signInWithEmailAndPassword(auth, email.trim(), password);
}

/** Sends the link that confirms the user's email address. */
export async function sendVerificationEmail(user: User): Promise<void> {
  await setAuthLanguage(currentLanguage());
  await sendEmailVerification(user);
}

/** The account exists, but the confirmation email did not go out. The user can request it again. */
export class VerificationEmailError extends Error {}

/** For whoever only has a name: enough to use a shared list. Returns the uid, also of someone who is signed in already. */
export async function signInAsGuest(): Promise<string> {
  return (auth.currentUser ?? (await signInAnonymously(auth)).user).uid;
}

/** A guest without a list anymore. Nobody could sign in to what is left of them, so it is deleted. */
export async function forgetGuest(): Promise<void> {
  try {
    if (auth.currentUser?.isAnonymous) await deleteUser(auth.currentUser);
  } catch (error) {
    console.warn('Could not delete the guest', error);
    await firebaseSignOut(auth);
  }
}

/**
 * Creates an account and signs in. The name is used for the person in the first household. Guests of a list keep their
 * uid, and with it their access.
 */
export async function registerWithEmail(name: string, email: string, password: string): Promise<void> {
  const guest = auth.currentUser?.isAnonymous ? auth.currentUser : null;
  const { user } = guest
    ? await linkWithCredential(guest, EmailAuthProvider.credential(email.trim(), password))
    : await createUserWithEmailAndPassword(auth, email.trim(), password);
  try {
    await updateProfile(user, { displayName: name.trim() });
    await sendVerificationEmail(user);
  } catch (error) {
    console.warn('Could not send the confirmation email', error);
    throw new VerificationEmailError();
  }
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
