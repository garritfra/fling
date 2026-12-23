import { GoogleAuthProvider, reauthenticateWithPopup, signInWithPopup, type User } from 'firebase/auth';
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

export const signInWithGoogle = () => completed(signInWithPopup(auth, provider));

export const reauthenticateWithGoogle = (user: User) => completed(reauthenticateWithPopup(user, provider));

export async function forgetGoogleAccount(): Promise<void> {}
