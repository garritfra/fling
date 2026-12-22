import { describe, expect, it } from 'vitest';
import { parseRecipeLine } from '../../src/modules/recipes/ingredientLine';

describe('Ingredient lines from recipes', () => {
  describe('understands English', () => {
    it.each([
      ['300 g flour', 300, 'g', 'flour'],
      ['1 egg(s)', 1, 'stk', 'egg'],
      ['2 large eggs', 2, 'stk', 'eggs'],
      ['1 pinch of salt', 1, 'prise', 'salt'],
      ['2 cloves of garlic', 2, 'stk', 'garlic'],
      ['2 cloves garlic', 2, 'stk', 'garlic'],
      ['1 heaped tsp salt', 1, 'tl', 'salt'],
      ['about 200 g flour', 200, 'g', 'flour'],
      ['approx. 200 g butter', 200, 'g', 'butter'],
      ['1 medium-sized onion(s) (finely chopped)', 1, 'stk', 'onion'],
      ['1 small jar tomatoes, chopped', 1, 'stk', 'tomatoes'],
      ['1 splash of lime juice', 1, 'stk', 'lime juice'],
      ['500 ml vegetable broth or stock', 500, 'ml', 'vegetable broth'],
      ['1/4 tsp chili flakes', 0.25, 'tl', 'chili flakes'],
      ['2 to 3 slices of bread', 3, 'stk', 'bread'],
    ])('%s', (raw, amount, unit, ingredientName) => {
      expect(parseRecipeLine(raw)).toMatchObject({ amount, unit, ingredientName });
    });
  });

  describe('understands German', () => {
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
  });

  it('leaves lines without an amount without an amount', () => {
    const line = parseRecipeLine('optional walnuts (or other nuts)');
    expect(line.amount).toBeUndefined();
    expect(line.ingredientName).toBe('walnuts');
    expect(parseRecipeLine('some lemon juice').ingredientName).toBe('lemon juice');
    const salt = parseRecipeLine('salt to taste');
    expect(salt.amount).toBeUndefined();
    expect(salt.ingredientName).toBe('salt');
  });

  it('leaves German lines without an amount without an amount', () => {
    const line = parseRecipeLine('evtl. Walnüsse (oder andere Nüsse)');
    expect(line.amount).toBeUndefined();
    expect(line.ingredientName).toBe('Walnüsse');
    expect(parseRecipeLine('etwas Zitronensaft').ingredientName).toBe('Zitronensaft');
  });

  it('remembers the count word', () => {
    expect(parseRecipeLine('2 cloves of garlic')).toMatchObject({ ingredientName: 'garlic', countWord: 'cloves' });
    expect(parseRecipeLine('1 cup cream').countWord).toBe('cup');
    expect(parseRecipeLine('300 g flour').countWord).toBeUndefined();
    expect(parseRecipeLine('2 Zehen Knoblauch')).toMatchObject({ ingredientName: 'Knoblauch', countWord: 'zehen' });
    expect(parseRecipeLine('1 Becher Sahne').countWord).toBe('becher');
    expect(parseRecipeLine('300 g Mehl').countWord).toBeUndefined();
  });

  it('keeps the name from the line for display', () => {
    expect(parseRecipeLine('1 splash of lime juice').name).toBe('splash of lime juice');
    expect(parseRecipeLine('1 Spritzer Limettensaft').name).toBe('Spritzer Limettensaft');
  });
});
