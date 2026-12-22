import { describe, expect, it } from 'vitest';
import type { Ingredient, WithId } from '../../schema';
import { findIngredient, mergedAliases, mergedLabelIds, newIngredient, normalizeName } from '../../src/lib/catalog';

const ing = (id: string, name: string, aliases: string[] = []): WithId<Ingredient> => ({
  id,
  ...newIngredient(name),
  aliases,
});

describe('Catalog matching', () => {
  const catalog = [
    ing('milk', 'Milk'),
    ing('tomato', 'Tomatoes'),
    ing('onion', 'Onion'),
    ing('egg', 'Egg', ['free-range eggs']),
    ing('berry', 'Berries'),
  ];
  const germanCatalog = [ing('milk', 'Milch'), ing('tomato', 'Tomaten'), ing('onion', 'Zwiebel'), ing('egg', 'Ei', ['eier'])];

  it('normalizes names', () => {
    expect(normalizeName('  Red   LENTILS ')).toBe('red lentils');
    expect(normalizeName('  Grüne   ÄPFEL ')).toBe('grüne äpfel');
  });

  it('finds by name and alias', () => {
    expect(findIngredient('milk', catalog)?.id).toBe('milk');
    expect(findIngredient('Free-range eggs', catalog)?.id).toBe('egg');
    expect(findIngredient('milch', germanCatalog)?.id).toBe('milk');
    expect(findIngredient('Eier', germanCatalog)?.id).toBe('egg');
  });

  it('matches English singular and plural', () => {
    expect(findIngredient('Tomato', catalog)?.id).toBe('tomato');
    expect(findIngredient('Onions', catalog)?.id).toBe('onion');
    expect(findIngredient('Eggs', catalog)?.id).toBe('egg');
    expect(findIngredient('Berry', catalog)?.id).toBe('berry');
    expect(findIngredient('Berries', [ing('berry', 'Berry')])?.id).toBe('berry');
  });

  it('matches German singular and plural', () => {
    expect(findIngredient('Tomate', germanCatalog)?.id).toBe('tomato');
    expect(findIngredient('Zwiebeln', germanCatalog)?.id).toBe('onion');
  });

  it('does not confuse German "Ei" (egg) and "Eis" (ice cream)', () => {
    expect(findIngredient('Eis', germanCatalog)).toBeUndefined();
    expect(findIngredient('Ei', [ing('ice', 'Eis')])).toBeUndefined();
  });

  it('returns nothing without a match', () => {
    expect(findIngredient('Butter', catalog)).toBeUndefined();
    expect(findIngredient('', catalog)).toBeUndefined();
  });

  it('turns the source into an alias when merging', () => {
    const target = ing('a', 'Peppers', ['pointed peppers']);
    const source = ing('b', 'Bell peppers', ['peppers']);
    expect(mergedAliases(target, source).sort()).toEqual(['bell peppers', 'pointed peppers']);
  });

  it('creates new items without a label', () => {
    expect(newIngredient('  red   lentils ')).toEqual({
      name: 'Red lentils',
      nameNormalized: 'red lentils',
      aliases: [],
      labelIds: [],
      pantryStaple: false,
    });
  });

  it('combines the labels when merging', () => {
    const target = { ...newIngredient('Detergent', ['toiletries']) };
    const source = { ...newIngredient('Persil', ['household', 'toiletries']) };
    expect(mergedLabelIds(target, source)).toEqual(['toiletries', 'household']);
  });
});
