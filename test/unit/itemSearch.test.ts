import { describe, expect, it } from 'vitest';
import type { Ingredient, WithId } from '../../schema';
import { resemblingItems, searchItems } from '../../src/catalog/search';
import { newIngredient } from '../../src/lib/catalog';

const ing = (id: string, name: string, aliases: string[] = []): WithId<Ingredient> => ({ id, ...newIngredient(name), aliases });

const catalog = [
  ing('avocado', 'Avocado'),
  ing('can', 'Canned tomatoes', ['tinned tomatoes']),
  ing('onion', 'Onion'),
  ing('spring', 'Spring onions'),
  ing('tomato', 'Tomatoes'),
];
const ids = (items: { id: string }[]) => items.map((item) => item.id);

describe('Search in the catalog', () => {
  it('puts the exact match first', () => {
    const { match, found } = searchItems('tomatoes', catalog);
    expect(match?.id).toBe('tomato');
    expect(ids(found)).toEqual(['tomato', 'can']);
  });

  it('includes a singular/plural match that does not contain the text', () => {
    expect(ids(searchItems('onions', catalog).found)).toEqual(['onion', 'spring']);
  });

  it('finds by alias', () => {
    expect(ids(searchItems('tinned', catalog).found)).toEqual(['can']);
  });

  it('only suggests similar items if nothing was found', () => {
    expect(searchItems('tomato', catalog).resembling).toEqual([]);
    expect(searchItems('Avocdo', catalog)).toMatchObject({ match: undefined, found: [], resembling: [{ id: 'avocado' }] });
  });

  it('finds nothing without text', () => {
    expect(searchItems(' ', catalog)).toEqual({ match: undefined, found: [], resembling: [] });
  });
});

describe('Possible duplicates', () => {
  it('lists typing mistakes before names that contain each other', () => {
    expect(ids(resemblingItems('Tomatoes', [ing('can', 'Canned tomatoes'), ing('typo', 'Tomatos'), ing('milk', 'Milk')]))).toEqual(['typo', 'can']);
  });
});
