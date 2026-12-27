import { describe, expect, it } from 'vitest';
import { describeAddition } from '../../src/modules/shopping/addition';

describe('describeAddition', () => {
  it('says when the household did not have the item yet', () => {
    expect(describeAddition(true, [], { amount: 2, unit: 'stk' })).toEqual({ type: 'newItem' });
  });

  it('only says that it was added if it was not on the list', () => {
    expect(describeAddition(false, [], { amount: 200, unit: 'g' })).toEqual({ type: 'added' });
  });

  it('says that it was already there if that changes nothing', () => {
    expect(describeAddition(false, [{ amount: 10, unit: 'stk' }], {})).toEqual({ type: 'alreadyThere' });
  });

  it('says that it was added if only the note is new', () => {
    expect(describeAddition(false, [{}], { note: 'ripe' })).toEqual({ type: 'added' });
    expect(describeAddition(false, [{}, { note: 'ripe' }], { note: 'ripe' })).toEqual({ type: 'alreadyThere' });
  });

  it('gives the new total, also with units that cannot be converted', () => {
    expect(describeAddition(false, [{ amount: 500, unit: 'ml' }], { amount: 2, unit: 'l' })).toEqual({
      type: 'total',
      totals: [{ amount: 2500, unit: 'ml' }],
    });
    expect(describeAddition(false, [{ amount: 200, unit: 'g' }, {}], { amount: 1, unit: 'bund' })).toMatchObject({
      type: 'total',
      totals: [{ amount: 200 }, { amount: 1 }],
    });
  });
});
