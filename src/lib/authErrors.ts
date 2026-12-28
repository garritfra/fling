import type { TranslationKey } from '../i18n/core';

const messages: Record<string, TranslationKey> = {
  // Which of the two is wrong is not told apart, so that nobody can find out who has an account.
  'auth/invalid-credential': 'signIn.wrongCredentials',
  'auth/wrong-password': 'signIn.wrongCredentials',
  'auth/user-not-found': 'signIn.wrongCredentials',
  'auth/invalid-email': 'signIn.invalidEmail',
  // When registering. It cannot be avoided that this reveals the account.
  'auth/email-already-in-use': 'register.emailInUse',
  'auth/weak-password': 'register.weakPassword',
  'auth/password-does-not-meet-requirements': 'register.weakPassword',
  'auth/user-disabled': 'signIn.disabled',
  // The sign-in provider is turned off in the Firebase project.
  'auth/operation-not-allowed': 'signIn.unavailable',
  'auth/too-many-requests': 'signIn.tooManyRequests',
  'auth/network-request-failed': 'signIn.offline',
  // Google sign-in with an address that belongs to an email account and that Firebase does not link on its own.
  'auth/account-exists-with-different-credential': 'signIn.useEmail',
  // Confirming with a different Google account than the one that is signed in.
  'auth/user-mismatch': 'signIn.otherAccount',
};

/** The text for an error of Firebase Auth, or `undefined` if there is none for it. */
export function authErrorKey(error: unknown): TranslationKey | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && Object.hasOwn(messages, code) ? messages[code] : undefined;
}

/** The Google account or its address already belongs to an account in Pudding, so a guest cannot be turned into it. */
export function isTaken(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return code === 'auth/credential-already-in-use' || code === 'auth/email-already-in-use';
}
