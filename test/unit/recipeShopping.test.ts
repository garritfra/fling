import { describe, expect, it } from 'vitest';
import type { Ingredient, Recipe, WithId } from '../../schema';
import { newIngredient } from '../../src/lib/catalog';
import { recipesUsing } from '../../src/modules/recipes/resolve';
import { alreadyOnList, shoppingCandidates } from '../../src/modules/recipes/shopping';

const catalog: WithId<Ingredient>[] = [
  { id: 'flour', ...newIngredient('Flour', ['baking']) },
  { id: 'egg', ...newIngredient('Eggs') },
  { id: 'garlic', ...newIngredient('Garlic') },
  { id: 'oil', ...newIngredient('Olive oil') },
  { id: 'water', ...newIngredient('Water', [], true) },
  { id: 'lemon', ...newIngredient('Lemon juice') },
];

const recipe: Pick<Recipe, 'ext'> = {
  ext: {
    servings: 4,
    ingredients: [
      { raw: '300 g flour', ingredientId: 'flour', amount: 300, unit: 'g' },
      { raw: '275 g flour', ingredientId: 'flour', amount: 275, unit: 'g' },
      { raw: '3 eggs', ingredientId: 'egg', amount: 3, unit: 'stk' },
      { raw: '2 cloves of garlic', ingredientId: 'garlic', amount: 2, unit: 'stk' },
      { raw: '2 tbsp olive oil', ingredientId: 'oil', amount: 2, unit: 'el' },
      { raw: '100 ml water', ingredientId: 'water', amount: 100, unit: 'ml' },
      { raw: 'some lemon juice', ingredientId: 'lemon' },
    ],
  },
};

describe('Recipe to the shopping list', () => {
  it('combines per ingredient and leaves kitchen measures and small portions without an amount', () => {
    expect(shoppingCandidates(recipe, 4, catalog).map(({ key: _key, ...rest }) => rest)).toEqual([
      { ingredientId: 'flour', name: 'Flour', amount: 575, unit: 'g', pantryStaple: false },
      { ingredientId: 'egg', name: 'Eggs', amount: 3, unit: 'stk', pantryStaple: false },
      { ingredientId: 'garlic', name: 'Garlic', pantryStaple: false },
      { ingredientId: 'oil', name: 'Olive oil', pantryStaple: false },
      { ingredientId: 'water', name: 'Water', amount: 100, unit: 'ml', pantryStaple: true },
      { ingredientId: 'lemon', name: 'Lemon juice', pantryStaple: false },
    ]);
  });

  it('scales to the desired servings and rounds piece counts up', () => {
    const half = shoppingCandidates(recipe, 2, catalog);
    expect(half[0]).toMatchObject({ amount: 288, unit: 'g' });
    expect(half[1]).toMatchObject({ amount: 2, unit: 'stk' });
    expect(shoppingCandidates(recipe, 8, catalog)[1]).toMatchObject({ amount: 6 });
  });

  it.each([
    ['2 cloves of garlic', 'garlic'],
    ['2 garlic cloves', 'garlic cloves'],
    ['3 slices of bread', 'bread'],
    ['2 Zehen Knoblauch', 'Knoblauch'],
    ['2 Knoblauchzehen', 'Knoblauchzehen'],
    ['3 Scheiben Brot', 'Brot'],
  ])('leaves the small portion in “%s” without an amount', (raw, name) => {
    const portions = { ext: { servings: 4, ingredients: [{ raw, ingredientId: 'gone', amount: 2, unit: 'stk' as const }] } };
    expect(shoppingCandidates(portions, 4, []).map(({ key: _key, ...rest }) => rest)).toEqual([{ name, pantryStaple: false }]);
  });

  it('survives deleted items: the name from the line counts', () => {
    // Without an item: no reference, the item is created again under this name when adding.
    const [flour, , , oil] = shoppingCandidates(recipe, 4, []);
    expect(flour).toEqual({ key: 'new:flour:g', name: 'flour', amount: 575, unit: 'g', pantryStaple: false });
    expect(oil).toEqual({ key: 'new:olive oil:', name: 'olive oil', pantryStaple: false });

    // If there is an item with this name again (under a new id), it applies, including its pantry setting.
    const recreated = [{ id: 'flour-2', ...newIngredient('Flour', [], true) }];
    expect(shoppingCandidates(recipe, 4, recreated)[0]).toMatchObject({ ingredientId: 'flour-2', pantryStaple: true });
  });
});

describe('Note “already on the list”', () => {
  const checkedAt = { toMillis: () => 1 };

  it('adds up the open entries of an item', () => {
    const items: Parameters<typeof alreadyOnList>[0] = [
      { ingredientId: 'flour', amount: 300, unit: 'g' },
      { ingredientId: 'flour', amount: 200, unit: 'g', checkedAt: null },
      { ingredientId: 'parsley', amount: 1, unit: 'bund' },
      { ingredientId: 'parsley', amount: 50, unit: 'g' },
      { ingredientId: 'milk', amount: 1500, unit: 'ml' },
    ];
    expect([...alreadyOnList(items)]).toEqual([
      ['flour', 'already on the list: 500 g'],
      ['parsley', 'already on the list: 50 g + 1 bunch'],
      ['milk', 'already on the list: 1.5 l'],
    ]);
    expect([...alreadyOnList(items, 'de')]).toEqual([
      ['flour', 'schon auf der Liste: 500 g'],
      ['parsley', 'schon auf der Liste: 50 g + 1 Bund'],
      ['milk', 'schon auf der Liste: 1,5 l'],
    ]);
  });

  it('gives no amount if the open entries have none', () => {
    expect(alreadyOnList([{ ingredientId: 'bread' }]).get('bread')).toBe('already on the list');
    expect(alreadyOnList([{ ingredientId: 'bread' }], 'de').get('bread')).toBe('schon auf der Liste');
    // Entries without an amount do not change the total of the others.
    expect(alreadyOnList([{ ingredientId: 'egg' }, { ingredientId: 'egg', amount: 6, unit: 'stk' }]).get('egg')).toBe(
      'already on the list: 6 pcs.',
    );
  });

  it('does not count checked entries', () => {
    const notes = alreadyOnList([
      { ingredientId: 'flour', amount: 300, unit: 'g', checkedAt },
      { ingredientId: 'egg', amount: 6, unit: 'stk', checkedAt },
      { ingredientId: 'egg', amount: 4, unit: 'stk' },
    ]);
    expect(notes.has('flour')).toBe(false);
    expect(notes.get('egg')).toBe('already on the list: 4 pcs.');
    expect(alreadyOnList([]).size).toBe(0);
  });
});

describe('Use of an item', () => {
  it('finds the recipes in which it is linked', () => {
    const other: Pick<Recipe, 'ext'> = { ext: { servings: 2, ingredients: [{ raw: '1 l water', ingredientId: 'water' }] } };
    expect(recipesUsing([recipe, other], 'water')).toEqual([recipe, other]);
    expect(recipesUsing([recipe, other], 'flour')).toEqual([recipe]);
    expect(recipesUsing([recipe, other], 'gone')).toEqual([]);
  });
});
