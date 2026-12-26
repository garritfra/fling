import { describe, expect, it } from 'vitest';
import type { Ingredient, WithId } from '../../schema';
import {
  findIngredient,
  matchedAlias,
  mergedAliases,
  mergedLabelIds,
  misspelledIngredients,
  nameOwner,
  newIngredient,
  normalizeName,
  oncePerName,
  similarIngredients,
  suggestIngredients,
} from '../../src/lib/catalog';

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

describe('Suggestions while typing', () => {
  const catalog = [
    ing('oat', 'Hafermilch'),
    ing('coconut', 'Kokos-Milch'),
    ing('rice', 'Milchreis'),
    ing('milk', 'Milch'),
    ing('oil', 'Olive oil'),
    ing('egg', 'Ei', ['eier']),
  ];
  const ids = (text: string, limit?: number) => suggestIngredients(text, catalog, limit).map((i) => i.id);

  it('ranks exact names, starts of names, words and other parts in this order', () => {
    expect(ids('milch')).toEqual(['milk', 'rice', 'coconut', 'oat']);
  });

  it('ignores case and surrounding spaces', () => {
    expect(ids('  OLIVE  o')).toEqual(['oil']);
  });

  it('finds words within a name and aliases', () => {
    expect(ids('oi')).toEqual(['oil']);
    expect(ids('eier')).toEqual(['egg']);
  });

  it('matches the middle of a word only from three letters on', () => {
    expect(ids('af')).toEqual([]);
    expect(ids('afe')).toEqual(['oat']);
  });

  it('returns nothing without text or a match, and respects the limit', () => {
    expect(ids(' ')).toEqual([]);
    expect(ids('butter')).toEqual([]);
    expect(ids('milch', 2)).toEqual(['milk', 'rice']);
  });
});

describe('nameOwner', () => {
  const catalog = [ing('milk', 'Milk'), ing('egg', 'Egg', ['free-range eggs'])];

  it('finds another item by its exact name or alias, but not the item itself', () => {
    expect(nameOwner(' MILK ', catalog, 'egg')?.id).toBe('milk');
    expect(nameOwner('Free-range eggs', catalog, 'milk')?.id).toBe('egg');
    expect(nameOwner('Milk', catalog, 'milk')).toBeUndefined();
    expect(nameOwner('Mil', catalog, 'egg')).toBeUndefined();
  });
});

describe('Typing mistakes', () => {
  const catalog = [ing('avocado', 'Avocado'), ing('tomato', 'Tomatoes'), ing('onion', 'Zwiebeln'), ing('egg', 'Ei'), ing('ice', 'Eis'), ing('milk', 'Milk')];
  const names = (text: string) => misspelledIngredients(text, catalog).map((i) => i.name);

  it.each([
    ['Avocdo', 'Avocado'],
    ['avcoado', 'Avocado'],
    ['Tomatos', 'Tomatoes'],
    ['Zwibeln', 'Zwiebeln'],
    ['Mikl', 'Milk'],
  ])('%s is probably %s', (text, name) => {
    expect(names(text)).toEqual([name]);
  });

  it('also looks at aliases', () => {
    expect(misspelledIngredients('scalions', [ing('onion', 'Spring onions', ['scallions'])]).map((i) => i.id)).toEqual(['onion']);
  });

  it('leaves short and really different names alone', () => {
    expect(names('Eia')).toEqual([]);
    expect(names('Butter')).toEqual([]);
    expect(names('Potatoes')).toEqual([]);
    expect(names('')).toEqual([]);
  });

  it('puts the closest name first', () => {
    const similar = [ing('b', 'Kartoffeln'), ing('a', 'Kartoffel')];
    expect(misspelledIngredients('Kartofel', similar).map((i) => i.id)).toEqual(['a', 'b']);
  });
});

describe('Why an item was found', () => {
  const tomatoes = ing('can', 'Canned tomatoes', ['chopped tomatoes', 'tinned tomatoes']);

  it('names the alias that matches', () => {
    expect(matchedAlias(tomatoes, 'Tinned')).toBe('tinned tomatoes');
  });

  it('says nothing if the name matches or nothing does', () => {
    expect(matchedAlias(tomatoes, 'tomatoes')).toBeUndefined();
    expect(matchedAlias(tomatoes, 'milk')).toBeUndefined();
    expect(matchedAlias(tomatoes, '')).toBeUndefined();
  });
});

describe('Suggesting similar items', () => {
  const names = (query: string, ...articles: string[]) =>
    similarIngredients(
      query,
      articles.map((name) => ({ id: name, ...newIngredient(name) })),
    ).map((i) => i.name);

  it('finds varieties and components', () => {
    expect(names('flour', 'Wheat flour', 'Milk')).toEqual(['Wheat flour']);
    expect(names('garlic cloves', 'Garlic', 'Onion')).toEqual(['Garlic']);
    expect(names('fresh parsley', 'Parsley')).toEqual(['Parsley']);
    expect(names('oil', 'Olive oil')).toEqual(['Olive oil']);
    expect(names('egg', 'Eggs')).toEqual(['Eggs']);
    expect(names('berries', 'Strawberries')).toEqual(['Strawberries']);
  });

  it('finds German varieties and components', () => {
    expect(names('Mehl', 'Weizenmehl', 'Milch')).toEqual(['Weizenmehl']);
    expect(names('Knoblauchzehen', 'Knoblauch', 'Zwiebel')).toEqual(['Knoblauch']);
    expect(names('frische Petersilie', 'Petersilie')).toEqual(['Petersilie']);
    expect(names('Öl', 'Olivenöl')).toEqual(['Olivenöl']);
    expect(names('Ei', 'Eier')).toEqual(['Eier']);
  });

  it('does not suggest arbitrary substrings', () => {
    expect(names('ice', 'Spices', 'Licorice sticks')).toEqual([]);
    expect(names('salt', 'Salted pretzels', 'Mushrooms')).toEqual(['Salted pretzels']);
    expect(names('', 'Flour')).toEqual([]);
    expect(names('x', 'Wax')).toEqual([]);
  });

  it('does not suggest arbitrary substrings in German, nor "Eis" (ice cream) for "Ei" (egg)', () => {
    expect(names('Ei', 'Reis', 'Weizenmehl', 'Eis')).toEqual([]);
    expect(names('Salz', 'Salzstangen', 'Pilze')).toEqual(['Salzstangen']);
  });

  it('lists the closest match first and respects aliases', () => {
    expect(names('berries', 'Strawberries', 'Blueberries', 'Frozen mixed berries')).toEqual([
      'Frozen mixed berries',
      'Blueberries',
      'Strawberries',
    ]);
    const catalogWithAlias = [{ id: 'corn', ...newIngredient('Maize'), aliases: ['corn'] }];
    expect(similarIngredients('Cornstarch', catalogWithAlias).map((i) => i.id)).toEqual(['corn']);
  });

  it('lists the closest German match first and respects aliases', () => {
    expect(names('Mehl', 'Dinkelvollkornmehl', 'Weizenmehl', 'Mehl Type 405')).toEqual([
      'Mehl Type 405',
      'Weizenmehl',
      'Dinkelvollkornmehl',
    ]);
    const catalogWithAlias = [{ id: 'tomato', ...newIngredient('Paradeiser'), aliases: ['tomaten'] }];
    expect(similarIngredients('Tomatenmark', catalogWithAlias).map((i) => i.id)).toEqual(['tomato']);
  });
});

it('creates an item once per name, however it is written', () => {
  const created: string[] = [];
  const itemFor = oncePerName((name) => `id${created.push(name)}`);
  expect(['Red  onion', 'Salt', 'red onion '].map(itemFor)).toEqual(['id1', 'id2', 'id1']);
  expect(created).toEqual(['Red  onion', 'Salt']);
});
