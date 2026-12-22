import { describe, expect, it } from 'vitest';
import type { Ingredient, Recipe, WithId } from '../../schema';
import { newIngredient } from '../../src/lib/catalog';
import { recipesUsing } from '../../src/modules/recipes/resolve';
import { alreadyOnList, shoppingCandidates } from '../../src/modules/recipes/shopping';

const catalog: WithId<Ingredient>[] = [
  { id: 'flour', ...newIngredient('Mehl', ['backen']) },
  { id: 'egg', ...newIngredient('Eier') },
  { id: 'garlic', ...newIngredient('Knoblauch') },
  { id: 'oil', ...newIngredient('Olivenöl') },
  { id: 'water', ...newIngredient('Wasser', [], true) },
  { id: 'lemon', ...newIngredient('Zitronensaft') },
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

  it('übersteht gelöschte Artikel: Der Name aus der Zeile zählt', () => {
    // Ohne Artikel: kein Verweis, der Artikel entsteht beim Übernehmen unter diesem Namen neu.
    const [flour, , , oil] = shoppingCandidates(recipe, 4, []);
    expect(flour).toEqual({ key: 'neu:mehl:g', name: 'Mehl', amount: 575, unit: 'g', pantryStaple: false });
    expect(oil).toEqual({ key: 'neu:olivenöl:', name: 'Olivenöl', pantryStaple: false });

    // Gibt es wieder einen Artikel dieses Namens (unter neuer ID), gilt der – samt Vorrat.
    const recreated = [{ id: 'flour-2', ...newIngredient('Mehl', [], true) }];
    expect(shoppingCandidates(recipe, 4, recreated)[0]).toMatchObject({ ingredientId: 'flour-2', pantryStaple: true });
  });
});

describe('Vermerk „schon auf der Liste“', () => {
  const checkedAt = { toMillis: () => 1 };

  it('summiert die offenen Einträge eines Artikels', () => {
    const notes = alreadyOnList([
      { ingredientId: 'flour', amount: 300, unit: 'g' },
      { ingredientId: 'flour', amount: 200, unit: 'g', checkedAt: null },
      { ingredientId: 'parsley', amount: 1, unit: 'bund' },
      { ingredientId: 'parsley', amount: 50, unit: 'g' },
      { ingredientId: 'milk', amount: 1500, unit: 'ml' },
    ]);
    expect([...notes]).toEqual([
      ['flour', 'schon auf der Liste: 500 g'],
      ['parsley', 'schon auf der Liste: 50 g + 1 Bund'],
      ['milk', 'schon auf der Liste: 1,5 l'],
    ]);
  });

  it('nennt keine Menge, wenn die offenen Einträge keine haben', () => {
    expect(alreadyOnList([{ ingredientId: 'bread' }]).get('bread')).toBe('schon auf der Liste');
    // Einträge ohne Menge ändern nichts an der Summe der anderen.
    expect(alreadyOnList([{ ingredientId: 'egg' }, { ingredientId: 'egg', amount: 6, unit: 'stk' }]).get('egg')).toBe(
      'schon auf der Liste: 6 Stk.',
    );
  });

  it('zählt Abgehaktes nicht', () => {
    const notes = alreadyOnList([
      { ingredientId: 'flour', amount: 300, unit: 'g', checkedAt },
      { ingredientId: 'egg', amount: 6, unit: 'stk', checkedAt },
      { ingredientId: 'egg', amount: 4, unit: 'stk' },
    ]);
    expect(notes.has('flour')).toBe(false);
    expect(notes.get('egg')).toBe('schon auf der Liste: 4 Stk.');
    expect(alreadyOnList([]).size).toBe(0);
  });
});

describe('Verwendung eines Artikels', () => {
  it('findet die Rezepte, in denen er verknüpft ist', () => {
    const other: Pick<Recipe, 'ext'> = { ext: { servings: 2, ingredients: [{ raw: '1 l Wasser', ingredientId: 'water' }] } };
    expect(recipesUsing([recipe, other], 'water')).toEqual([recipe, other]);
    expect(recipesUsing([recipe, other], 'flour')).toEqual([recipe]);
    expect(recipesUsing([recipe, other], 'gone')).toEqual([]);
  });
});
