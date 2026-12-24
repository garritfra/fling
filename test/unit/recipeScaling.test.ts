import { afterEach, describe, expect, it } from 'vitest';
import type { Unit } from '../../schema';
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
    expect(displayIngredient({ raw: '1 tsp curry powder', amount: 1, unit: 'tl' }, 0.5).amount).toBe('½ tsp');
    expect(displayIngredient({ raw: '1 can of coconut milk', amount: 1, unit: 'dose' }, 2).amount).toBe('2 cans');
  });

  it('shows amounts in the app language and leaves the name as written', () => {
    setCurrentLanguage('de');
    expect(displayIngredient({ raw: '700 g Hokkaidokürbis', amount: 700, unit: 'g' }, 2)).toEqual({
      amount: '1,4 kg',
      name: 'Hokkaidokürbis',
    });
    expect(displayIngredient({ raw: '1 TL Currypulver', amount: 1, unit: 'tl' }, 0.5).amount).toBe('½ TL');
    expect(displayIngredient({ raw: '1 can of coconut milk', amount: 1, unit: 'dose' }, 2)).toEqual({
      amount: '2 Dosen',
      name: 'coconut milk',
    });
    expect(displayIngredient({ raw: '3 apples', amount: 3, unit: 'stk' }, 0.5).amount).toBe('1½');
  });

  it('rounds scaled amounts to what a kitchen can measure', () => {
    const scaled = (amount: number, unit: Unit, factor: number) => displayIngredient({ raw: 'x', amount, unit }, factor).amount;
    expect(scaled(250, 'g', 7 / 4)).toBe('440 g'); // 437.5
    expect(scaled(30, 'g', 7 / 4)).toBe('55 g'); // 52.5
    expect(scaled(3, 'el', 7 / 4)).toBe('5¼ tbsp');
    expect(scaled(1, 'stk', 7 / 4)).toBe('1¾');
    expect(scaled(2, 'stk', 1 / 3)).toBe('⅔');
    expect(scaled(1, 'stk', 0.95)).toBe('1');
    expect(scaled(5, 'stk', 0.99)).toBe('5');
  });

  it('hardly changes small amounts, where rounding would matter', () => {
    expect(displayIngredient({ raw: '7 g dry yeast', amount: 7, unit: 'g' }, 0.5).amount).toBe('3.5 g');
    expect(displayIngredient({ raw: '1 tsp salt', amount: 1, unit: 'tl' }, 1 / 8).amount).toBe('0.13 tsp');
    expect(displayIngredient({ raw: '1 tsp salt', amount: 1, unit: 'tl' }, 1 / 4).amount).toBe('¼ tsp');
  });

  it('leaves amounts for the base servings as they are', () => {
    expect(displayIngredient({ raw: '437 g flour', amount: 437, unit: 'g' }).amount).toBe('437 g');
    expect(displayIngredient({ raw: '1.5 tsp salt', amount: 1.5, unit: 'tl' }).amount).toBe('1.5 tsp');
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
