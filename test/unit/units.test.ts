import { describe, expect, it } from 'vitest';
import { units } from '../../schema';
import { languages } from '../../src/i18n/core';
import { parseAmount } from '../../src/lib/parseIngredientLine';
import { formatAmount, toBaseUnit } from '../../src/lib/units';

describe('formatAmount', () => {
  it.each([
    [1500, 'g', '1.5 kg', '1,5 kg'],
    [1000, 'g', '1 kg', '1 kg'],
    [250, 'g', '250 g', '250 g'],
    [2.5, 'g', '2.5 g', '2,5 g'],
    [2000, 'ml', '2 l', '2 l'],
    [330, 'ml', '330 ml', '330 ml'],
    [2, 'dose', '2 cans', '2 Dosen'],
    [1, 'dose', '1 can', '1 Dose'],
    [0.5, 'tl', '0.5 tsp', '0,5 TL'],
    [3, 'stk', '3 pcs.', '3 Stk.'],
  ] as const)('%d %s -> %s / %s', (amount, unit, english, german) => {
    expect(formatAmount(amount, unit)).toBe(english);
    expect(formatAmount(amount, unit, 'en')).toBe(english);
    expect(formatAmount(amount, unit, 'de')).toBe(german);
  });

  it('writes every unit so that the parser reads it again, in both languages', () => {
    for (const language of languages) {
      for (const unit of units) {
        for (const amount of [1, 2.5]) {
          expect(parseAmount(formatAmount(amount, unit, language)), `${language} ${unit}`).toEqual(toBaseUnit(amount, unit));
        }
      }
    }
  });
});
