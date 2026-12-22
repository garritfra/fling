import { describe, expect, it } from 'vitest';
import type { RecipeDraft } from '../../schema';
import { newIngredient } from '../../src/lib/catalog';
import { matchesSearch } from '../../src/modules/recipes/search';

const catalog = new Map([
  ['lentils', newIngredient('Red lentils')],
  ['onion', newIngredient('Onion')],
]);

const recipe = (name: string, lines: [raw: string, ingredientId: string | null][]): Pick<RecipeDraft['recipe'], 'name' | 'ext'> => ({
  name,
  ext: { servings: 4, ingredients: lines.map(([raw, ingredientId]) => ({ raw, ingredientId })) },
});

const soup = recipe("Grandma's soup", [
  ['250 g lentils', 'lentils'],
  ['1 medium-sized onion(s)', 'onion'],
  ['2 tbsp dal mix', 'lentils'],
]);
const cake = recipe('Cheesecake', [['300 g flour', 'gone']]);

describe('Search in the recipe list', () => {
  const found = (search: string) => [soup, cake].filter((r) => matchesSearch(r, search, catalog)).map((r) => r.name);

  it('finds by recipe name', () => {
    expect(found('cake')).toEqual(['Cheesecake']);
    expect(found("  GRANDMA'S   Soup ")).toEqual(["Grandma's soup"]);
  });

  it('finds by ingredient lines', () => {
    expect(found('lentils')).toEqual(["Grandma's soup"]);
    expect(found('Flour')).toEqual(['Cheesecake']);
  });

  it('finds by the names of linked items', () => {
    expect(found('red lentils')).toEqual(["Grandma's soup"]);
    expect(found('onion')).toEqual(["Grandma's soup"]);
  });

  it('matches everything without a search text and nothing without a match', () => {
    expect(found('')).toEqual(["Grandma's soup", 'Cheesecake']);
    expect(found('   ')).toEqual(["Grandma's soup", 'Cheesecake']);
    expect(found('quark')).toEqual([]);
  });

  it('searches only name and lines in drafts', () => {
    const draft = recipe('Dal', [
      ['250 g lentils', null],
      ['1 onion', 'onion'],
    ]);
    expect(matchesSearch(draft, 'dal')).toBe(true);
    expect(matchesSearch(draft, 'lentils')).toBe(true);
    expect(matchesSearch(soup, 'red lentils')).toBe(false);
    expect(matchesSearch(draft, 'red')).toBe(false);
  });
});
