import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Ingredient, List, Recipe, ShoppingItem, type WithId } from '../../schema';
import { deleteRecipes, updateRecipe } from '../../src/modules/recipes/api';
import { buildRecipe, editedLine, initialFields, initialLines, type EditorFields } from '../../src/modules/recipes/editor';
import { toJson } from '../../src/modules/recipes/recipeFiles';

/** The web app is usually newer than the installed ones, so documents can have fields this version does not know. */

const written = new Map<string, unknown>();
vi.mock('@react-native-firebase/firestore', () => ({
  Timestamp: { now: () => ({ toMillis: () => 1 }) },
  collection: (_db: unknown, ...path: string[]) => path.join('/'),
  doc: (parent: string, id: string) => `${parent}/${id}`,
  setDoc: async (ref: string, data: unknown) => void written.set(ref, data),
}));
vi.mock('../../src/core/firebase', () => ({
  db: {},
  fireAndForget: () => {},
  writeAll: (writes: ((batch: object) => void)[]) => {
    const batch = {
      set: (ref: string, data: unknown) => void written.set(ref, data),
      delete: (ref: string) => void written.delete(ref),
    };
    writes.forEach((write) => write(batch));
  },
}));
vi.mock('../../src/modules/recipes/shareApi', () => ({ restorePages: () => {} }));

const createdAt = { toMillis: () => 0 };
const catalog: WithId<Ingredient>[] = [
  { id: 'flour', name: 'Flour', nameNormalized: 'flour', aliases: [], labelIds: [], pantryStaple: false },
];
const stored = {
  '@type': 'Recipe',
  name: 'Bread',
  description: 'Good.',
  totalTime: 'PT1H',
  isBasedOn: 'https://example.com/bread',
  recipeIngredient: ['500 g flour'],
  recipeInstructions: [
    { '@type': 'HowToStep', text: 'Knead.', timer: 10 },
    { '@type': 'HowToStep', text: 'Bake.' },
  ],
  ext: {
    servings: 4,
    difficulty: 'easy',
    ingredients: [{ raw: '500 g flour', ingredientId: 'flour', amount: 500, unit: 'g', group: 'Dough' }],
  },
  share: { id: 'link', sharedAt: createdAt, sharedBy: 'p1', views: 3 },
  fromLink: true,
  labelIds: ['l1'],
  createdAt,
};
const recipe: WithId<Recipe> = { ...Recipe.parse(stored), id: 'r1' };
const path = 'households/h1/recipes/r1';

function save(changes: Partial<EditorFields>, line = '500 g flour') {
  const lines = initialLines(recipe, catalog).map((l) => editedLine(l, line, catalog));
  updateRecipe('h1', recipe, buildRecipe(recipe, { ...initialFields(recipe), lines, ...changes }, (name) => name));
  return written.get(path);
}

describe('Fields only a newer version knows', () => {
  beforeEach(() => written.clear());

  it('are kept when reading', () => {
    expect(Recipe.parse(stored)).toEqual(stored);
    const item = { ingredientId: 'flour', source: { type: 'recipe', recipeId: 'r1', servings: 2 }, createdAt, createdBy: 'p1', note: 'x' };
    expect(ShoppingItem.parse(item)).toEqual(item);
    expect(Ingredient.parse({ ...catalog[0], category: 'baking' })).toHaveProperty('category', 'baking');
    expect(List.parse({ name: 'Market', labelIds: [], createdAt, icon: 'cart' })).toHaveProperty('icon', 'cart');
  });

  it('survive saving a recipe that was not changed', () => {
    expect(save({})).toEqual({ '@context': 'https://schema.org', ...stored });
  });

  it('survive changes, also those of the lines and steps', () => {
    expect(save({ name: 'Rye bread', servings: 2, steps: ['Knead.', 'Rest.'] }, '300 g flour')).toMatchObject({
      name: 'Rye bread',
      labelIds: ['l1'],
      share: { id: 'link', views: 3 },
      recipeInstructions: [{ text: 'Knead.', timer: 10 }, { text: 'Rest.' }],
      ext: { servings: 2, difficulty: 'easy', ingredients: [{ raw: '300 g flour', amount: 300, group: 'Dough' }] },
    });
  });

  it('do not bring back what was cleared', () => {
    const saved = save({ note: '', source: '', totalMinutes: undefined });
    for (const field of ['description', 'isBasedOn', 'totalTime', 'id']) expect(saved).not.toHaveProperty(field);
  });

  it('come back when deleting is undone', () => {
    const undo = deleteRecipes('h1', [recipe]);
    expect(written.has(path)).toBe(false);
    undo();
    expect(written.get(path)).toEqual(stored);
  });

  it('are not exported', () => {
    const exported = JSON.parse(toJson(recipe));
    expect(Object.keys(exported).sort()).toEqual(
      ['@type', 'description', 'isBasedOn', 'name', 'recipeIngredient', 'recipeInstructions', 'recipeYield', 'totalTime', 'url'],
    );
    expect(exported.recipeInstructions[0]).toEqual({ '@type': 'HowToStep', text: 'Knead.' });
  });
});
