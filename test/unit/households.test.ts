import { describe, expect, it } from 'vitest';
import type { Household, Invite, Person, WithId } from '../../schema';
import { adminsOf, nextAdmin, openHouseholds, openInvites, pickHousehold, residentsOf } from '../../src/lib/households';

const ts = (ms: number) => ({ toMillis: () => ms });
const household = (id: string, createdAt: number, extra: Partial<Household> = {}): WithId<Household> => ({
  id,
  name: id,
  memberUids: ['garrit'],
  activeModules: [],
  createdAt: ts(createdAt),
  ...extra,
});

const home = household('home', 1);
const holiday = household('holiday', 2, { memberUids: ['garrit', 'lia', 'tom'] });

describe('Households', () => {
  it('lists only those that are not deleted, the oldest first', () => {
    const deleted = household('deleted', 0, { deletedAt: ts(5) });
    expect(openHouseholds([holiday, deleted, home]).map((h) => h.id)).toEqual(['home', 'holiday']);
  });

  it('picks the selected household', () => {
    expect(pickHousehold([home, holiday], ['holiday', 'home'])?.id).toBe('holiday');
  });

  it('stays with the previous one as long as the selected one has not loaded yet', () => {
    expect(pickHousehold([home, holiday], ['new', 'holiday'])?.id).toBe('holiday');
  });

  it('picks the oldest without a valid selection', () => {
    expect(pickHousehold([home, holiday], [null, undefined])?.id).toBe('home');
    expect(pickHousehold([home], ['left'])?.id).toBe('home');
    expect(pickHousehold([], ['left'])).toBeUndefined();
  });
});

describe('Admins', () => {
  const memberUids = ['garrit', 'lia', 'tom'];

  it('are the stored ones who are still members', () => {
    expect(adminsOf({ memberUids, adminUids: ['tom', 'gone', 'lia'] })).toEqual(['lia', 'tom']);
  });

  it('fall back to the longest-standing member', () => {
    expect(adminsOf({ memberUids })).toEqual(['garrit']);
    expect(adminsOf({ memberUids, adminUids: [] })).toEqual(['garrit']);
    expect(adminsOf({ memberUids, adminUids: ['gone'] })).toEqual(['garrit']);
    expect(adminsOf({ memberUids: [] })).toEqual([]);
  });

  it('are succeeded only when the last one leaves', () => {
    expect(nextAdmin({ memberUids, adminUids: ['garrit'] }, 'garrit')).toBe('lia');
    expect(nextAdmin({ memberUids }, 'garrit')).toBe('lia');
    expect(nextAdmin({ memberUids, adminUids: ['garrit', 'tom'] }, 'garrit')).toBeUndefined();
    expect(nextAdmin({ memberUids, adminUids: ['garrit'] }, 'lia')).toBeUndefined();
    expect(nextAdmin({ memberUids: ['garrit'] }, 'garrit')).toBeUndefined();
  });
});

describe('Residents', () => {
  const person = (id: string, extra: Partial<Person> = {}): WithId<Person> => ({ id, displayName: id, ...extra });

  it('are the user, then admins, members and guests by name', () => {
    const people = [
      person('Zoe'),
      person('Anna'),
      person('Tom', { uid: 'tom' }),
      person('Garrit', { uid: 'garrit' }),
      person('Lia', { uid: 'lia' }),
    ];
    const residents = residentsOf({ memberUids: ['garrit', 'tom', 'lia'], adminUids: ['garrit'] }, people, 'tom');
    expect(residents.map((r) => [r.person?.displayName, r.role])).toEqual([
      ['Tom', 'member'],
      ['Garrit', 'admin'],
      ['Lia', 'member'],
      ['Anna', 'guest'],
      ['Zoe', 'guest'],
    ]);
  });

  it('do not include former members and removed guests', () => {
    const people = [person('Garrit', { uid: 'garrit' }), person('Tom', { uid: 'tom' }), person('Anna', { removedAt: ts(1) })];
    expect(residentsOf({ memberUids: ['garrit'] }, people, 'garrit').map((r) => r.key)).toEqual(['garrit']);
  });

  it('include members who have not said who they are, because they have access', () => {
    expect(residentsOf({ memberUids: ['garrit', 'new'] }, [], 'garrit')[1]).toEqual({
      key: 'new',
      uid: 'new',
      role: 'member',
      person: undefined,
    });
  });
});

describe('Open invitations', () => {
  const link = (name: string) => name.padEnd(25, '0');
  const invite = (id: string, householdId: string, expiresAt: number, usedAt?: number): WithId<Invite> => ({
    id,
    householdId,
    createdBy: 'garrit',
    expiresAt: ts(expiresAt),
    ...(usedAt === undefined ? {} : { usedAt: ts(usedAt) }),
  });

  it('are those of the household that are neither used nor expired', () => {
    const invites = [
      invite(link('open'), 'home', 200),
      invite(link('used'), 'home', 200, 50),
      invite(link('old'), 'home', 100),
      invite(link('other'), 'holiday', 200),
      // The short code belongs to its link.
      invite('ABC234', 'home', 200),
    ];
    expect(openInvites(invites, 'home', 100).map((i) => i.id)).toEqual([link('open')]);
  });

  it('list the one that expires last first', () => {
    const invites = [invite(link('soon'), 'home', 200), invite(link('late'), 'home', 300)];
    expect(openInvites(invites, 'home', 100).map((i) => i.id)).toEqual([link('late'), link('soon')]);
  });
});
