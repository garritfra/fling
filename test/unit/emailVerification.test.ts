import { describe, expect, it } from 'vitest';
import { needsEmailVerification } from '../../src/lib/emailVerification';

const account = (changes: Partial<Parameters<typeof needsEmailVerification>[0]> = {}) => ({
  isAnonymous: false,
  emailVerified: false,
  metadata: { creationTime: '2026-12-24T10:00:00.000Z' },
  providerData: [{ providerId: 'password' }],
  ...changes,
});

describe('needsEmailVerification', () => {
  it('asks new email accounts to confirm their address', () => {
    expect(needsEmailVerification(account())).toBe(true);
  });

  it('does not ask guests of a list, who have no address', () => {
    expect(needsEmailVerification(account({ isAnonymous: true, providerData: [] }))).toBe(false);
  });

  it('is done once the address is confirmed', () => {
    expect(needsEmailVerification(account({ emailVerified: true }))).toBe(false);
  });

  it('does not lock out accounts from the Flutter app', () => {
    expect(needsEmailVerification(account({ metadata: { creationTime: '2026-12-22T23:59:59.000Z' } }))).toBe(false);
    expect(needsEmailVerification(account({ metadata: {} }))).toBe(false);
  });

  it('does not ask accounts with Google', () => {
    expect(needsEmailVerification(account({ providerData: [{ providerId: 'google.com' }] }))).toBe(false);
    expect(
      needsEmailVerification(account({ providerData: [{ providerId: 'password' }, { providerId: 'google.com' }] })),
    ).toBe(false);
  });
});
