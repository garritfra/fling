import { describe, expect, it } from 'vitest';
import { displayIngredient, scaleFactor } from '../../src/modules/recipes/scaling';

describe('Portionen skalieren', () => {
  it('berechnet den Faktor aus gewünschten und Basis-Portionen', () => {
    expect(scaleFactor(6, 4)).toBe(1.5);
    expect(scaleFactor(4, 4)).toBe(1);
    expect(scaleFactor(0, 4)).toBe(1);
  });

  it('skaliert Mengen und rundet sinnvoll', () => {
    expect(displayIngredient({ raw: '700 g Hokkaidokürbis', amount: 700, unit: 'g' }, 2)).toEqual({
      amount: '1,4 kg',
      name: 'Hokkaidokürbis',
    });
    expect(displayIngredient({ raw: '1 TL Currypulver', amount: 1, unit: 'tl' }, 0.5).amount).toBe('0,5 TL');
    expect(displayIngredient({ raw: '1 Dose Kokosmilch', amount: 1, unit: 'dose' }, 2).amount).toBe('2 Dosen');
  });

  it('zeigt Stückzahlen ohne Einheit und den Zusatz getrennt', () => {
    expect(displayIngredient({ raw: '6 Äpfel (z. B. Elstar)', amount: 6, unit: 'stk' }, 0.5)).toEqual({
      amount: '3',
      name: 'Äpfel',
      note: 'z. B. Elstar',
    });
  });

  it('zeigt Zeilen ohne Menge im Original', () => {
    expect(displayIngredient({ raw: 'etwas Zitronensaft' }, 3)).toEqual({ amount: '', name: 'etwas Zitronensaft' });
  });
});
