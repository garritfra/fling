import { afterEach, describe, expect, it } from 'vitest';
import { setCurrentLanguage } from '../../src/i18n/core';
import { displayIngredient, scaleFactor } from '../../src/modules/recipes/scaling';

afterEach(() => setCurrentLanguage('en'));

describe('Scaling servings', () => {
  it('calculates the factor from the desired and the base servings', () => {
    expect(scaleFactor(6, 4)).toBe(1.5);
    expect(scaleFactor(4, 4)).toBe(1);
    expect(scaleFactor(0, 4)).toBe(1);
  });

  it('scales amounts and rounds sensibly', () => {
    expect(displayIngredient({ raw: '700 g butternut squash', amount: 700, unit: 'g' }, 2)).toEqual({
      amount: '1.4 kg',
      name: 'butternut squash',
    });
    expect(displayIngredient({ raw: '1 tsp curry powder', amount: 1, unit: 'tl' }, 0.5).amount).toBe('0.5 tsp');
    expect(displayIngredient({ raw: '1 can of coconut milk', amount: 1, unit: 'dose' }, 2).amount).toBe('2 cans');
  });

  it('shows amounts in the app language and leaves the name as written', () => {
    setCurrentLanguage('de');
    expect(displayIngredient({ raw: '700 g Hokkaidokürbis', amount: 700, unit: 'g' }, 2)).toEqual({
      amount: '1,4 kg',
      name: 'Hokkaidokürbis',
    });
    expect(displayIngredient({ raw: '1 TL Currypulver', amount: 1, unit: 'tl' }, 0.5).amount).toBe('0,5 TL');
    expect(displayIngredient({ raw: '1 can of coconut milk', amount: 1, unit: 'dose' }, 2)).toEqual({
      amount: '2 Dosen',
      name: 'coconut milk',
    });
    expect(displayIngredient({ raw: '3 apples', amount: 3, unit: 'stk' }, 0.5).amount).toBe('1,5');
  });

  it('shows piece counts without a unit and the note separately', () => {
    expect(displayIngredient({ raw: '6 apples (e.g. Gala)', amount: 6, unit: 'stk' }, 0.5)).toEqual({
      amount: '3',
      name: 'apples',
      note: 'e.g. Gala',
    });
  });

  it('shows lines without an amount as written', () => {
    expect(displayIngredient({ raw: 'some lemon juice' }, 3)).toEqual({ amount: '', name: 'some lemon juice' });
  });
});
