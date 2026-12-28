import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Household } from '../../schema';
import { AssistantError, actions } from '../../src/assistant/actions';
import { createIngredient } from '../../src/catalog/api';
import { newIngredient } from '../../src/lib/catalog';
import { setCurrentLanguage } from '../../src/i18n/core';
import { addShoppingItems, setChecked } from '../../src/modules/shopping/api';

const at = { toMillis: () => 0 };
const data: Record<string, { id: string }[]> = {};

vi.mock('@react-native-firebase/firestore', () => ({}));
vi.mock('../../src/core/firebase', () => ({ db: {}, fireAndForget: () => undefined }));
vi.mock('../../src/core/useQuery', () => ({ useQuery: () => undefined }));
vi.mock('../../src/catalog/api', () => ({ createIngredient: vi.fn((_: string, name: string) => `new-${name}`) }));
vi.mock('../../src/modules/recipes/shareApi', () => ({}));
vi.mock('../../src/modules/shopping/api', () => ({ addShoppingItems: vi.fn(), setChecked: vi.fn() }));
vi.mock('../../src/assistant/household', () => ({
  openActiveHousehold: async () => ({
    household: { id: 'h1', name: 'Home' } as Household & { id: string },
    me: { id: 'p1', displayName: 'Garrit' },
    read: async (name: string) => data[name] ?? [],
  }),
  syncWrites: async () => undefined,
}));

const manual = { source: { type: 'manual' }, createdAt: at, createdBy: 'p1' };

beforeEach(() => {
  vi.clearAllMocks();
  setCurrentLanguage('en');
  Object.assign(data, {
    labels: [{ id: 'dairy', name: 'Dairy', createdAt: at }],
    ingredients: [
      { id: 'milk', ...newIngredient('Milk', ['dairy']) },
      { id: 'flour', ...newIngredient('Flour') },
      { id: 'salt', ...newIngredient('Salt', [], true) },
    ],
    shoppingItems: [
      { id: 'a', ingredientId: 'milk', amount: 1000, unit: 'ml', ...manual },
      { id: 'b', ingredientId: 'milk', amount: 500, unit: 'ml', ...manual },
      { id: 'c', ingredientId: 'flour', checkedAt: at, ...manual },
    ],
    recipes: [
      {
        id: 'r1',
        name: 'Pancakes',
        totalTime: 'PT20M',
        recipeIngredient: ['200 g flour', '1 pinch of salt', '2 eggs'],
        recipeInstructions: [{ '@type': 'HowToStep', text: 'Mix and fry.' }],
        ext: {
          servings: 2,
          ingredients: [
            { raw: '200 g flour', ingredientId: 'flour', amount: 200, unit: 'g' },
            { raw: '1 pinch of salt', ingredientId: 'salt', amount: 1, unit: 'prise' },
            { raw: '2 eggs', ingredientId: 'deleted', amount: 2, unit: 'stk' },
          ],
        },
        createdAt: at,
      },
    ],
  });
});

describe('addShoppingItems', () => {
  it('uses existing items and understands amounts', async () => {
    const result = await actions.addShoppingItems({ items: ['2 l milk'] });
    expect(addShoppingItems).toHaveBeenCalledWith(
      'h1',
      [{ ingredientId: 'milk', amount: 2000, unit: 'ml' }],
      { type: 'manual' },
      'p1',
    );
    expect(createIngredient).not.toHaveBeenCalled();
    expect(result).toEqual({ household: 'Home', items: [{ id: 'milk', name: 'Milk', amount: '2 l', labels: ['Dairy'] }] });
  });

  it('keeps notes', async () => {
    const result = await actions.addShoppingItems({ items: ['milk (lactose-free)'] });
    expect(vi.mocked(addShoppingItems).mock.calls[0][1]).toMatchObject([{ ingredientId: 'milk', note: 'lactose-free' }]);
    expect(result.items).toEqual([{ id: 'milk', name: 'Milk', note: 'lactose-free', labels: ['Dairy'] }]);
  });

  it('creates an unknown item once', async () => {
    await actions.addShoppingItems({ items: ['Bread', '2 bread'] });
    expect(createIngredient).toHaveBeenCalledTimes(1);
    expect(vi.mocked(addShoppingItems).mock.calls[0][1].map((i) => i.ingredientId)).toEqual(['new-Bread', 'new-Bread']);
  });

  it.each([{}, { items: [] }, { items: ['Milk', ' '] }])('adds nothing for %j', async (params) => {
    await expect(actions.addShoppingItems(params)).rejects.toMatchObject({ code: 'invalid' });
    expect(addShoppingItems).not.toHaveBeenCalled();
  });
});

describe('shopping list', () => {
  it('returns open items with their total', async () => {
    expect((await actions.getShoppingList()).items).toEqual([
      { id: 'milk', name: 'Milk', amount: '1.5 l', labels: ['Dairy'] },
    ]);
  });

  it('returns notes', async () => {
    Object.assign(data.shoppingItems[1], { note: 'lactose-free' });
    expect((await actions.getShoppingList()).items).toMatchObject([{ id: 'milk', note: 'lactose-free' }]);
  });

  it('checks off all open entries of an item', async () => {
    await actions.checkOffShoppingItems({ itemIds: ['milk'] });
    const [, items, checked] = vi.mocked(setChecked).mock.calls[0];
    expect(items.map((item) => item.id)).toEqual(['a', 'b']);
    expect(checked).toBe(true);
  });

  it('checks off nothing if one of the items is not open', async () => {
    await expect(actions.checkOffShoppingItems({ itemIds: ['milk', 'flour'] })).rejects.toBeInstanceOf(AssistantError);
    expect(setChecked).not.toHaveBeenCalled();
  });
});

describe('recipes', () => {
  it('searches names and ingredients', async () => {
    expect(await actions.searchRecipes({ query: 'flour' })).toEqual({
      recipes: [{ id: 'r1', name: 'Pancakes', servings: 2, totalMinutes: 20 }],
      total: 1,
    });
    expect((await actions.searchRecipes({})).total).toBe(1);
    expect((await actions.searchRecipes({ query: 'lentils' })).total).toBe(0);
  });

  it('returns ingredients and steps', async () => {
    expect(await actions.getRecipe({ recipeId: 'r1' })).toMatchObject({
      ingredients: ['200 g flour', '1 pinch of salt', '2 eggs'],
      steps: ['Mix and fry.'],
    });
    await expect(actions.getRecipe({ recipeId: 'x' })).rejects.toMatchObject({ code: 'notFound' });
  });

  it('adds scaled ingredients without pantry items', async () => {
    const result = await actions.addRecipeToShoppingList({ recipeId: 'r1', servings: 4 });
    expect(addShoppingItems).toHaveBeenCalledWith(
      'h1',
      [
        { ingredientId: 'flour', amount: 400, unit: 'g' },
        { ingredientId: 'new-eggs', amount: 4, unit: 'stk' },
      ],
      { type: 'recipe', recipeId: 'r1' },
      'p1',
    );
    expect(result).toMatchObject({ servings: 4, skippedPantryItems: ['Salt'] });
    expect(result.added.map((entry) => entry.id)).toEqual(['flour', 'new-eggs']);
  });

  it('rejects impossible servings', async () => {
    await expect(actions.addRecipeToShoppingList({ recipeId: 'r1', servings: 0 })).rejects.toMatchObject({ code: 'invalid' });
  });
});
