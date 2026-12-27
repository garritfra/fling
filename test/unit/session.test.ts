import { describe, expect, it } from 'vitest';
import type { Household, WithId } from '../../schema';
import { needsNewHousehold, noKnownHouseholds, sessionStatus, wasRemoved, withHouseholds } from '../../src/lib/session';

const household = (id: string, memberUids = ['garrit']): WithId<Household> => ({
  id,
  name: id,
  memberUids,
  activeModules: [],
  createdAt: { toMillis: () => 0 },
});
const confirmed = { loaded: true, fromCache: false };

describe('The status', () => {
  const ready = {
    authReady: true,
    signedIn: true,
    anonymous: false,
    needsVerification: false,
    hasHousehold: true,
    people: confirmed,
    hasPerson: true,
  };

  it('follows the steps from starting the app to using it', () => {
    expect(sessionStatus({ ...ready, authReady: false })).toBe('loading');
    expect(sessionStatus({ ...ready, signedIn: false })).toBe('signedOut');
    expect(sessionStatus({ ...ready, needsVerification: true })).toBe('needsVerification');
    expect(sessionStatus({ ...ready, anonymous: true, hasHousehold: false })).toBe('guest');
    expect(sessionStatus({ ...ready, hasHousehold: false })).toBe('loading');
    expect(sessionStatus({ ...ready, people: { loaded: false, fromCache: true } })).toBe('loading');
    expect(sessionStatus(ready)).toBe('ready');
  });

  it('is ready offline too, but only asks who the user is once the server knows no person', () => {
    const cached = { loaded: true, fromCache: true };
    expect(sessionStatus({ ...ready, people: cached })).toBe('ready');
    expect(sessionStatus({ ...ready, people: cached, hasPerson: false })).toBe('loading');
    expect(sessionStatus({ ...ready, hasPerson: false })).toBe('needsPerson');
  });
});

describe('A household is created', () => {
  const none = { ...confirmed, households: [] };

  it('on first sign-in, once the server confirms that there is none', () => {
    expect(needsNewHousehold(noKnownHouseholds, null, none)).toBe(true);
    expect(needsNewHousehold(noKnownHouseholds, null, { ...none, loaded: false })).toBe(false);
    expect(needsNewHousehold(noKnownHouseholds, null, { ...none, fromCache: true })).toBe(false);
    expect(needsNewHousehold(noKnownHouseholds, null, { ...confirmed, households: [household('home')] })).toBe(false);
  });

  it('if this device still has one selected that is gone', () => {
    expect(needsNewHousehold(noKnownHouseholds, 'gone', none)).toBe(true);
  });

  it('after being removed from the only one, but not while the joined one is on its way', () => {
    const known = withHouseholds(noKnownHouseholds, [household('home')]);
    expect(needsNewHousehold(known, 'home', none)).toBe(true);
    expect(needsNewHousehold(known, 'joined', none)).toBe(false);
  });

  it('only once if the server rejects it', () => {
    const created = withHouseholds({ ...noKnownHouseholds, createdId: 'new' }, [household('new')]);
    expect(needsNewHousehold(created, 'new', none)).toBe(false);
  });

  it('again after others have joined the created one and removed the user', () => {
    const shared = withHouseholds({ ...noKnownHouseholds, createdId: 'new' }, [household('new', ['garrit', 'lia'])]);
    expect(needsNewHousehold(withHouseholds(shared, []), 'new', none)).toBe(true);
  });
});

describe('Being removed from the active household', () => {
  it('is noticed when it disappears while it is selected', () => {
    expect(wasRemoved('home', 'home', [household('holiday')])).toBe(true);
    expect(wasRemoved('home', null, [])).toBe(true);
    expect(wasRemoved('home', 'home', [household('home')])).toBe(false);
  });

  it('is not the same as leaving, which selects another one first', () => {
    expect(wasRemoved('home', 'holiday', [household('holiday')])).toBe(false);
  });
});
