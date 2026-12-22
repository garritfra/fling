import { describe, expect, it } from 'vitest';
import type { Household, WithId } from '../../schema';
import { openHouseholds, pickHousehold } from '../../src/lib/households';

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
