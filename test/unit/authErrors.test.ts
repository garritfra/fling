import { describe, expect, it } from 'vitest';
import { authErrorKey, isTaken } from '../../src/lib/authErrors';

describe('authErrorKey', () => {
  it('does not reveal whether the account exists', () => {
    const keys = ['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found'].map((code) => authErrorKey({ code }));
    expect(new Set(keys)).toEqual(new Set(['signIn.wrongCredentials']));
  });

  it('has a text for a sign-in method that is turned off', () => {
    expect(authErrorKey({ code: 'auth/operation-not-allowed' })).toBe('signIn.unavailable');
  });

  it('says that an address is taken when registering', () => {
    expect(authErrorKey({ code: 'auth/email-already-in-use' })).toBe('register.emailInUse');
  });

  it('has no text for unknown errors', () => {
    expect(authErrorKey({ code: 'auth/something-else' })).toBeUndefined();
    expect(authErrorKey({ code: 'toString' })).toBeUndefined();
    expect(authErrorKey(new Error('failed'))).toBeUndefined();
    expect(authErrorKey(null)).toBeUndefined();
  });
});

it('isTaken recognizes that a guest cannot become an account that exists', () => {
  expect(isTaken({ code: 'auth/credential-already-in-use' })).toBe(true);
  expect(isTaken({ code: 'auth/email-already-in-use' })).toBe(true);
  expect(isTaken({ code: 'auth/network-request-failed' })).toBe(false);
  expect(isTaken(null)).toBe(false);
});
