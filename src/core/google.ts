import {
  GoogleAuthProvider,
  linkWithCredential,
  reauthenticateWithCredential,
  signInWithCredential,
  type User,
} from '@react-native-firebase/auth';
import { GoogleSignin, statusCodes } from '@react-native-google-signin/google-signin';
import Constants from 'expo-constants';
import { isTaken } from '../lib/authErrors';
import { auth } from './firebase';

// The web client id comes from google-services.json (see app.config.ts).
GoogleSignin.configure({
  webClientId: Constants.expoConfig?.extra?.googleWebClientId,
});

/** Returns `null` if the user cancels the dialog or it is already open. */
async function googleCredential() {
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  try {
    const response = await GoogleSignin.signIn();
    return response.type === 'success' ? GoogleAuthProvider.credential(response.data.idToken) : null;
  } catch (error) {
    if ((error as { code?: string }).code === statusCodes.IN_PROGRESS) return null;
    throw error;
  }
}

/** Returns false if the user cancels the dialog. Guests of a list keep their uid, unless they already had an account. */
export async function signInWithGoogle(): Promise<boolean> {
  const credential = await googleCredential();
  if (!credential) return false;
  if (auth.currentUser?.isAnonymous) {
    try {
      await linkWithCredential(auth.currentUser, credential);
      return true;
    } catch (error) {
      if (!isTaken(error)) throw error;
    }
  }
  await signInWithCredential(auth, credential);
  return true;
}

/** Has the user confirm who they are. Returns false if they cancel the dialog. */
export async function reauthenticateWithGoogle(user: User): Promise<boolean> {
  const credential = await googleCredential();
  if (!credential) return false;
  await reauthenticateWithCredential(user, credential);
  return true;
}

/** The next Google sign-in asks which account to use. */
export async function forgetGoogleAccount(): Promise<void> {
  await GoogleSignin.signOut();
}
