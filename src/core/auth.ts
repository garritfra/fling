import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { GoogleAuthProvider, signInWithCredential, signOut as firebaseSignOut } from '@react-native-firebase/auth';
import Constants from 'expo-constants';
import { auth } from './firebase';

// Google sign-in only. The web client id comes from google-services.json (see app.config.ts).
GoogleSignin.configure({
  webClientId: Constants.expoConfig?.extra?.googleWebClientId,
});

/** Returns false if the user cancels the dialog. */
export async function signInWithGoogle(): Promise<boolean> {
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  const response = await GoogleSignin.signIn();
  if (response.type !== 'success') return false;
  const credential = GoogleAuthProvider.credential(response.data.idToken);
  await signInWithCredential(auth, credential);
  return true;
}

export async function signOut(): Promise<void> {
  await GoogleSignin.signOut();
  await firebaseSignOut(auth);
}
