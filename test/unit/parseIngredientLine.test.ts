import { describe, expect, it } from 'vitest';
import { parseAmount, parseIngredientLine } from '../../src/lib/parseIngredientLine';

describe('parseIngredientLine', () => {
  describe('understands English', () => {
    it.each([
      ['2 l milk', { amount: 2000, unit: 'ml', name: 'milk' }],
      ['500g flour', { amount: 500, unit: 'g', name: 'flour' }],
      ['1.5 kg potatoes', { amount: 1500, unit: 'g', name: 'potatoes' }],
      ['8 oz cream cheese', { amount: 226.8, unit: 'g', name: 'cream cheese' }],
      ['1 lb ground beef', { amount: 453.6, unit: 'g', name: 'ground beef' }],
      ['3 eggs', { amount: 3, unit: 'stk', name: 'eggs' }],
      ['3 pcs. lemons', { amount: 3, unit: 'stk', name: 'lemons' }],
      ['1 bunch of parsley', { amount: 1, unit: 'bund', name: 'parsley' }],
      ['2 bunches parsley', { amount: 2, unit: 'bund', name: 'parsley' }],
      ['1 pack of baking powder', { amount: 1, unit: 'packung', name: 'baking powder' }],
      ['2 cans of tomatoes', { amount: 2, unit: 'dose', name: 'tomatoes' }],
      ['1 tin tomatoes', { amount: 1, unit: 'dose', name: 'tomatoes' }],
      ['1/2 tsp salt', { amount: 0.5, unit: 'tl', name: 'salt' }],
      ['½ lemon', { amount: 0.5, unit: 'stk', name: 'lemon' }],
      ['3 tbsp oil', { amount: 3, unit: 'el', name: 'oil' }],
      ['1½ tablespoons oil', { amount: 1.5, unit: 'el', name: 'oil' }],
      ['1 1/2 cups rice', { amount: 1.5, unit: 'stk', name: 'cups rice' }],
      ['2-3 onions', { amount: 3, unit: 'stk', name: 'onions' }],
      ['2 to 3 onions', { amount: 3, unit: 'stk', name: 'onions' }],
      ['2 to 3 tbsp oil', { amount: 3, unit: 'el', name: 'oil' }],
      ['2 tomatoes', { amount: 2, unit: 'stk', name: 'tomatoes' }],
      ['1 pinch of salt', { amount: 1, unit: 'prise', name: 'salt' }],
      ['2 cl rum', { amount: 20, unit: 'ml', name: 'rum' }],
      ['2x yogurt', { amount: 2, unit: 'stk', name: 'yogurt' }],
      ['milk 2l', { amount: 2000, unit: 'ml', name: 'milk' }],
      ['tomatoes 2 cans', { amount: 2, unit: 'dose', name: 'tomatoes' }],
      ['eggs 10', { amount: 10, unit: 'stk', name: 'eggs' }],
      ['bread', { name: 'bread' }],
      ['  red   lentils ', { name: 'red lentils' }],
      ['7up', { name: '7up' }],
    ])('%s', (input, expected) => {
      expect(parseIngredientLine(input)).toEqual(expected);
    });
  });

  describe('understands German', () => {
    it.each([
      ['2 l Milch', { amount: 2000, unit: 'ml', name: 'Milch' }],
      ['500g Mehl', { amount: 500, unit: 'g', name: 'Mehl' }],
      ['1,5 kg Kartoffeln', { amount: 1500, unit: 'g', name: 'Kartoffeln' }],
      ['1.5 kg Kartoffeln', { amount: 1500, unit: 'g', name: 'Kartoffeln' }],
      ['3 Eier', { amount: 3, unit: 'stk', name: 'Eier' }],
      ['1 Bund Petersilie', { amount: 1, unit: 'bund', name: 'Petersilie' }],
      ['1 Pck. Backpulver', { amount: 1, unit: 'packung', name: 'Backpulver' }],
      ['2 Dosen Tomaten', { amount: 2, unit: 'dose', name: 'Tomaten' }],
      ['1/2 TL Salz', { amount: 0.5, unit: 'tl', name: 'Salz' }],
      ['½ Zitrone', { amount: 0.5, unit: 'stk', name: 'Zitrone' }],
      ['1½ EL Öl', { amount: 1.5, unit: 'el', name: 'Öl' }],
      ['1 1/2 Tassen Reis', { amount: 1.5, unit: 'stk', name: 'Tassen Reis' }],
      ['2-3 Zwiebeln', { amount: 3, unit: 'stk', name: 'Zwiebeln' }],
      ['2 bis 3 Zwiebeln', { amount: 3, unit: 'stk', name: 'Zwiebeln' }],
      ['1 Prise Salz', { amount: 1, unit: 'prise', name: 'Salz' }],
      ['2 cl Rum', { amount: 20, unit: 'ml', name: 'Rum' }],
      ['2x Joghurt', { amount: 2, unit: 'stk', name: 'Joghurt' }],
      ['Milch 2l', { amount: 2000, unit: 'ml', name: 'Milch' }],
      ['Eier 10', { amount: 10, unit: 'stk', name: 'Eier' }],
      ['Brot', { name: 'Brot' }],
      ['  rote   Linsen ', { name: 'rote Linsen' }],
    ])('%s', (input, expected) => {
      expect(parseIngredientLine(input)).toEqual(expected);
    });
  });

  it('splits off notes', () => {
    expect(parseIngredientLine('200 g flour (whole wheat)')).toEqual({ amount: 200, unit: 'g', name: 'flour', note: 'whole wheat' });
    expect(parseIngredientLine('1 onion, finely diced')).toEqual({
      amount: 1,
      unit: 'stk',
      name: 'onion',
      note: 'finely diced',
    });
    expect(parseIngredientLine('1 Zwiebel, fein gewürfelt')).toEqual({
      amount: 1,
      unit: 'stk',
      name: 'Zwiebel',
      note: 'fein gewürfelt',
    });
  });

  it('finds the amount next to a note in parentheses, wherever it is', () => {
    const milk = { amount: 2000, unit: 'ml', name: 'milk', note: 'lactose-free' };
    for (const line of ['2 l milk (lactose-free)', 'milk 2 l (lactose-free)', 'milk (lactose-free) 2 l']) {
      expect(parseIngredientLine(line)).toEqual(milk);
    }
  });

  it('recognizes a note while it is being typed', () => {
    expect(parseIngredientLine('Avocado (')).toEqual({ name: 'Avocado' });
    expect(parseIngredientLine('Avocado (but not the exp')).toEqual({ name: 'Avocado', note: 'but not the exp' });
  });

  it('does not take a decimal comma for the start of a note', () => {
    expect(parseIngredientLine('Milch 3,5 %')).toEqual({ name: 'Milch 3,5 %' });
  });

  it('returns an empty name if only an amount is given', () => {
    expect(parseIngredientLine('2 l')).toEqual({ amount: 2000, unit: 'ml', name: '' });
  });
});

describe('parseAmount', () => {
  it('reads an amount without a name, including the way the app shows it', () => {
    expect(parseAmount('2 l')).toEqual({ amount: 2000, unit: 'ml' });
    expect(parseAmount('1.5 kg')).toEqual({ amount: 1500, unit: 'g' });
    expect(parseAmount('3')).toEqual({ amount: 3, unit: 'stk' });
    expect(parseAmount('3 pcs.')).toEqual({ amount: 3, unit: 'stk' });
    expect(parseAmount('2 cans')).toEqual({ amount: 2, unit: 'dose' });
    expect(parseAmount('1 pack')).toEqual({ amount: 1, unit: 'packung' });
  });

  it('reads German amounts', () => {
    expect(parseAmount('1,5 kg')).toEqual({ amount: 1500, unit: 'g' });
    expect(parseAmount('3 Stk.')).toEqual({ amount: 3, unit: 'stk' });
    expect(parseAmount('2 Dosen')).toEqual({ amount: 2, unit: 'dose' });
    expect(parseAmount('1 Pkg.')).toEqual({ amount: 1, unit: 'packung' });
  });

  it('understands empty text as “no amount” and reports what it cannot read', () => {
    expect(parseAmount('  ')).toEqual({});
    expect(parseAmount('a lot')).toBeUndefined();
    expect(parseAmount('2 buckets')).toBeUndefined();
    expect(parseAmount('viel')).toBeUndefined();
    expect(parseAmount('2 Eimer')).toBeUndefined();
  });
});
