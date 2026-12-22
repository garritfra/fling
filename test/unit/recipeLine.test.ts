import { describe, expect, it } from 'vitest';
import { parseRecipeLine } from '../../src/modules/recipes/ingredientLine';

describe('Zutatenzeilen aus Rezepten', () => {
  it.each([
    ['300 g Mehl', 300, 'g', 'Mehl'],
    ['1 Ei(er)', 1, 'stk', 'Ei'],
    ['1 Prise(n) Salz', 1, 'prise', 'Salz'],
    ['2 Zehe/n Knoblauch', 2, 'stk', 'Knoblauch'],
    ['1 TL, gestr. Zimt', 1, 'tl', 'Zimt'],
    ['ca. 200 g Butter', 200, 'g', 'Butter'],
    ['1 m.-große Zwiebel(n) (fein gehackt)', 1, 'stk', 'Zwiebel'],
    ['1 kl. Glas Tomaten, stückige', 1, 'stk', 'Tomaten'],
    ['1 Spritzer Limettensaft', 1, 'stk', 'Limettensaft'],
    ['500 ml Gemüsebrühe oder -fond', 500, 'ml', 'Gemüsebrühe'],
    ['1/4 TL Chiliflocken', 0.25, 'tl', 'Chiliflocken'],
  ])('%s', (raw, amount, unit, ingredientName) => {
    expect(parseRecipeLine(raw)).toMatchObject({ amount, unit, ingredientName });
  });

  it('lässt Zeilen ohne Menge ohne Menge', () => {
    const line = parseRecipeLine('evtl. Walnüsse (oder andere Nüsse)');
    expect(line.amount).toBeUndefined();
    expect(line.ingredientName).toBe('Walnüsse');
    expect(parseRecipeLine('etwas Zitronensaft').ingredientName).toBe('Zitronensaft');
  });

  it('merkt sich das Zählwort', () => {
    expect(parseRecipeLine('2 Zehen Knoblauch')).toMatchObject({ ingredientName: 'Knoblauch', countWord: 'zehen' });
    expect(parseRecipeLine('1 Becher Sahne').countWord).toBe('becher');
    expect(parseRecipeLine('300 g Mehl').countWord).toBeUndefined();
  });

  it('behält den Namen aus der Zeile für die Anzeige', () => {
    expect(parseRecipeLine('1 Spritzer Limettensaft').name).toBe('Spritzer Limettensaft');
  });
});
