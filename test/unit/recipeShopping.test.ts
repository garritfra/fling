import { describe, expect, it } from 'vitest';
import type { Ingredient, Recipe, WithId } from '../../schema';
import { newIngredient } from '../../src/lib/catalog';
import { shoppingCandidates } from '../../src/modules/recipes/shopping';

const catalog: WithId<Ingredient>[] = [
  { id: 'flour', ...newIngredient('Mehl', 'Gewürze & Backen') },
  { id: 'egg', ...newIngredient('Eier', 'Kühlregal') },
  { id: 'garlic', ...newIngredient('Knoblauch', 'Obst & Gemüse') },
  { id: 'oil', ...newIngredient('Olivenöl', 'Vorrat') },
  { id: 'water', ...newIngredient('Wasser', 'Getränke', true) },
  { id: 'lemon', ...newIngredient('Zitronensaft', 'Vorrat') },
];

const recipe: Pick<Recipe, 'ext'> = {
  ext: {
    servings: 4,
    ingredients: [
      { raw: '300 g Mehl', ingredientId: 'flour', amount: 300, unit: 'g' },
      { raw: '275 g Mehl', ingredientId: 'flour', amount: 275, unit: 'g' },
      { raw: '3 Eier', ingredientId: 'egg', amount: 3, unit: 'stk' },
      { raw: '2 Zehen Knoblauch', ingredientId: 'garlic', amount: 2, unit: 'stk' },
      { raw: '2 EL Olivenöl', ingredientId: 'oil', amount: 2, unit: 'el' },
      { raw: '100 ml Wasser', ingredientId: 'water', amount: 100, unit: 'ml' },
      { raw: 'etwas Zitronensaft', ingredientId: 'lemon' },
    ],
  },
};

describe('Rezept auf die Einkaufsliste', () => {
  it('fasst pro Zutat zusammen und lässt Küchenmaße und Kleinstmengen ohne Menge', () => {
    expect(shoppingCandidates(recipe, 4, catalog).map(({ key: _key, ...rest }) => rest)).toEqual([
      { ingredientId: 'flour', name: 'Mehl', amount: 575, unit: 'g', pantryStaple: false },
      { ingredientId: 'egg', name: 'Eier', amount: 3, unit: 'stk', pantryStaple: false },
      { ingredientId: 'garlic', name: 'Knoblauch', pantryStaple: false },
      { ingredientId: 'oil', name: 'Olivenöl', pantryStaple: false },
      { ingredientId: 'water', name: 'Wasser', amount: 100, unit: 'ml', pantryStaple: true },
      { ingredientId: 'lemon', name: 'Zitronensaft', pantryStaple: false },
    ]);
  });

  it('skaliert auf die gewünschten Portionen und rundet Stückzahlen auf', () => {
    const half = shoppingCandidates(recipe, 2, catalog);
    expect(half[0]).toMatchObject({ amount: 288, unit: 'g' });
    expect(half[1]).toMatchObject({ amount: 2, unit: 'stk' });
    expect(shoppingCandidates(recipe, 8, catalog)[1]).toMatchObject({ amount: 6 });
  });

  it('kommt ohne Katalog-Eintrag aus', () => {
    expect(shoppingCandidates(recipe, 4, [])[3]).toMatchObject({ name: 'Olivenöl', pantryStaple: false });
  });
});
