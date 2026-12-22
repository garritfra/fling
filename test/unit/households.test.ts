import { describe, expect, it } from 'vitest';
import type { Household, Person, WithId } from '../../schema';
import { adminsOf, nextAdmin, openHouseholds, pickHousehold, residentsOf } from '../../src/lib/households';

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
