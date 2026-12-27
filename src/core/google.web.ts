import {
  GoogleAuthProvider,
  linkWithPopup,
  reauthenticateWithPopup,
  signInWithCredential,
  signInWithPopup,
  type AuthError,
  type User,
} from 'firebase/auth';
import { isTaken } from '../lib/authErrors';
import { auth } from './firebaseApp.web';

const provider = new GoogleAuthProvider();
// Always ask which account to use, so there is none to forget when signing out.
provider.setCustomParameters({ prompt: 'select_account' });

const CANCELLED = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'];

/** Returns false if the user closes the popup. */
async function completed(popup: Promise<unknown>): Promise<boolean> {
  try {
    await popup;
    return true;
  } catch (error) {
    if (CANCELLED.includes((error as { code?: string }).code ?? '')) return false;
    throw error;
  }
}

/** Guests of a list keep their uid, unless they already had an account. */
async function linkGuest(guest: User): Promise<unknown> {
  try {
    return await linkWithPopup(guest, provider);
  } catch (error) {
    const credential = isTaken(error) ? GoogleAuthProvider.credentialFromError(error as AuthError) : null;
    if (!credential) throw error;
    return signInWithCredential(auth, credential);
  }
}

export const signInWithGoogle = () =>
  completed(auth.currentUser?.isAnonymous ? linkGuest(auth.currentUser) : signInWithPopup(auth, provider));

export const reauthenticateWithGoogle = (user: User) => completed(reauthenticateWithPopup(user, provider));

export async function forgetGoogleAccount(): Promise<void> {}
