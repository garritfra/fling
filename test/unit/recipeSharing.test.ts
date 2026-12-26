import { describe, expect, it } from 'vitest';
import { SharedRecipe, type Recipe, type WithId } from '../../schema';
import { findSaved, fitsOnPage, fromSharedRecipe, toSharedRecipe } from '../../src/modules/recipes/sharing';

const recipe = (extra: Partial<Recipe> = {}): WithId<Recipe> => ({
  id: 'r1',
  '@context': 'https://schema.org',
  '@type': 'Recipe',
  name: 'Soup',
  description: 'From grandma',
  image: 'https://example.org/soup.jpg',
  recipeYield: '4',
  totalTime: 'PT30M',
  recipeIngredient: ['2 onions'],
  recipeInstructions: [{ '@type': 'HowToStep', text: 'Cook.' }],
  ext: { servings: 4, ingredients: [{ raw: '2 onions', amount: 2, ingredientId: 'onion' }] },
  createdAt: { toMillis: () => 0 },
  ...extra,
});

describe('toSharedRecipe', () => {
  it('contains the recipe and nothing about the household', () => {
    const shared = toSharedRecipe(recipe({ share: { id: 's1', sharedAt: { toMillis: () => 0 }, sharedBy: 'p1' } }), 'en');
    expect(shared).toEqual({
      name: 'Soup',
      description: 'From grandma',
      totalTime: 'PT30M',
      servings: 4,
      ingredients: ['2 onions'],
      steps: ['Cook.'],
      language: 'en',
    });
    expect(SharedRecipe.safeParse(shared).success).toBe(true);
  });

  it('leaves the text of other websites to them', () => {
    const shared = toSharedRecipe(recipe({ isBasedOn: 'https://example.org/soup' }), 'en');
    expect(shared).toMatchObject({ ingredients: ['2 onions'], steps: [], source: 'https://example.org/soup' });
    expect(shared).not.toHaveProperty('description');
  });

  it('keeps everything of a recipe from a book', () => {
    expect(toSharedRecipe(recipe({ isBasedOn: 'Grandma’s book' }), 'en')).toMatchObject({ steps: ['Cook.'], source: 'Grandma’s book' });
  });

  it('can be read as a recipe again', () => {
    expect(fromSharedRecipe(toSharedRecipe(recipe(), 'en'))).toMatchObject({
      name: 'Soup',
      recipeYield: '4',
      recipeIngredient: ['2 onions'],
      recipeInstructions: [{ text: 'Cook.' }],
    });
  });
});

describe('fitsOnPage', () => {
  it('keeps to the limits of the security rules', () => {
    const fits = (extra: Partial<Recipe>) => fitsOnPage(toSharedRecipe(recipe(extra), 'en'));
    expect(fits({ name: 'x'.repeat(500), description: 'x'.repeat(10_000) })).toBe(true);
    expect(fits({ name: 'x'.repeat(501) })).toBe(false);
    expect(fits({ description: 'x'.repeat(10_001) })).toBe(false);
    expect(fits({ recipeInstructions: Array(301).fill({ '@type': 'HowToStep', text: 'Cook.' }) })).toBe(false);
  });
});

describe('findSaved', () => {
  const shared = toSharedRecipe(recipe(), 'en');

  it('finds the original and an earlier copy', () => {
    const original = recipe({ name: 'New name', share: { id: 's1', sharedAt: { toMillis: () => 0 }, sharedBy: 'p1' } });
    expect(findSaved('s1', shared, [original])).toBe(original);
    const copy = recipe({ name: 'soup' });
    expect(findSaved('s1', shared, [copy])).toBe(copy);
  });

  it('does not mistake another recipe with the same name for it', () => {
    const other = recipe({ ext: { servings: 2, ingredients: [{ raw: '1 leek', ingredientId: 'leek' }] } });
    expect(findSaved('s1', shared, [other])).toBeUndefined();
  });

  it('does not match recipes without a source by their missing source', () => {
    expect(findSaved('s1', shared, [recipe({ name: 'Bread' })])).toBeUndefined();
  });
});
