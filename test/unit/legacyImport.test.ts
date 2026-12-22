import { afterEach, describe, expect, it } from 'vitest';
import { Recipe, ShoppingItem, type Ingredient, type Label, type List, type WithId } from '../../schema';
import { setCurrentLanguage } from '../../src/i18n/core';
import { newIngredient } from '../../src/lib/catalog';
import { describeLegacyHousehold, importedElsewhereHint, legacyHouseholdIds, type LegacyHousehold } from '../../src/legacy/data';
import { planImport, type ImportTarget } from '../../src/legacy/plan';

const ts = (ms: number) => ({ toMillis: () => ms });
const options = { personId: 'garrit', timestamp: ts };

const target: ImportTarget = {
  labels: [
    { id: 'toiletries', name: 'Toiletries', createdAt: ts(0) },
    { id: 'chilled', name: 'Chilled', createdAt: ts(1) },
  ] satisfies WithId<Label>[],
  lists: [{ id: 'supermarket', name: 'Supermarket', labelIds: ['chilled'], createdAt: ts(0) }] satisfies WithId<List>[],
  ingredients: [{ id: 'milk', ...newIngredient('Milk', ['chilled']) }] satisfies WithId<Ingredient>[],
};

let nextId = 0;
const item = (text: string, { checked = false, tags = [] as string[] } = {}) => ({ id: `i${nextId++}`, text, checked, tags });
const old = (parts: Partial<LegacyHousehold>): LegacyHousehold => ({
  id: 'old',
  name: 'Home',
  importedInto: [],
  lists: [],
  templates: [],
  ...parts,
});

describe('Importing old lists', () => {
  it('turns a list into a label and a list, and open entries into items on the shopping list', () => {
    const plan = planImport(
      [old({ lists: [{ id: 'l1', name: 'Drugstore', items: [item('2 toothbrushes'), item('Soap', { checked: true })] }] })],
      target,
      options,
    );
    expect(plan.labels.map((l) => l.name)).toEqual(['Drugstore']);
    expect(plan.lists).toMatchObject([{ name: 'Drugstore', labelIds: [plan.labels[0].id] }]);
    expect(plan.ingredients.map((i) => [i.name, i.labelIds])).toEqual([
      ['Toothbrushes', [plan.labels[0].id]],
      ['Soap', [plan.labels[0].id]],
    ]);
    // Checked entries only become items.
    expect(plan.shoppingItems).toMatchObject([{ ingredientId: plan.ingredients[0].id, amount: 2, unit: 'stk', createdBy: 'garrit' }]);
    plan.shoppingItems.forEach((entry) => expect(ShoppingItem.safeParse(entry).success).toBe(true));
  });

  it('reuses existing labels, lists and items', () => {
    const plan = planImport(
      [
        old({
          lists: [
            { id: 'l1', name: 'toiletries ', items: [item('milk')] },
            { id: 'l2', name: 'Supermarket', items: [item('Milk')] },
          ],
        }),
      ],
      target,
      options,
    );
    expect(plan.labels.map((l) => l.name)).toEqual(['Supermarket']);
    expect(plan.lists).toMatchObject([{ name: 'toiletries', labelIds: ['toiletries'] }]);
    expect(plan.listLabels).toEqual([{ listId: 'supermarket', labelIds: [plan.labels[0].id] }]);
    expect(plan.ingredients).toEqual([]);
    expect(plan.ingredientLabels).toEqual([{ ingredientId: 'milk', labelIds: ['toiletries', plan.labels[0].id] }]);
  });

  it.each(['All', 'Alle'])('keeps empty lists and does not create a second list for “%s”', (all) => {
    const plan = planImport(
      [old({ lists: [{ id: 'l1', name: 'DIY store', items: [] }, { id: 'l2', name: all, items: [item('Bread')] }] })],
      target,
      options,
    );
    expect(plan.lists.map((l) => l.name)).toEqual(['DIY store']);
    expect(plan.shoppingItems).toHaveLength(1);
  });

  it('loses no text that the parser splits off as a note', () => {
    const texts = ['Bread, butter', 'Cheese (grated)', '12', '200 g flour, whole wheat'];
    const plan = planImport([old({ lists: [{ id: 'l', name: 'L', items: texts.map((t) => item(t)) }] })], target, options);
    expect(plan.ingredients.map((i) => i.name).sort()).toEqual(['12', 'Bread, butter', 'Cheese, grated', 'Flour, whole wheat']);
  });

  it('turns tags into labels, but not the name of an applied template', () => {
    const plan = planImport(
      [
        old({
          lists: [{ id: 'l1', name: 'Drugstore', items: [item('Pasta', { tags: ['Lasagna', 'Pantry', ' '] })] }],
          templates: [{ id: 't1', name: 'Lasagna', items: [] }],
        }),
      ],
      target,
      options,
    );
    expect(plan.labels.map((l) => l.name)).toEqual(['Drugstore', 'Pantry']);
    expect(plan.ingredients[0].labelIds).toEqual(plan.labels.map((l) => l.id));
  });

  it('turns a template into a valid recipe with the same items', () => {
    const plan = planImport(
      [
        old({
          lists: [{ id: 'l1', name: 'Drugstore', items: [item('Ground beef')] }],
          templates: [{ id: 't1', name: 'Lasagna', items: [item('500 g ground beef', { tags: ['Meat'] }), item('Milk')] }],
        }),
      ],
      target,
      options,
    );
    const [recipe] = plan.recipes;
    expect(Recipe.safeParse(recipe).success).toBe(true);
    expect(recipe).toMatchObject({ id: 'legacy-t1', name: 'Lasagna', recipeIngredient: ['500 g ground beef', 'Milk'] });
    const [meat] = plan.ingredients;
    expect(recipe.ext.ingredients).toEqual([
      { raw: '500 g ground beef', ingredientId: meat.id, amount: 500, unit: 'g' },
      { raw: 'Milk', ingredientId: 'milk' },
    ]);
    expect(plan.ingredients).toHaveLength(1);
    expect(meat.labelIds).toEqual(plan.labels.map((l) => l.id));
    // Templates do not end up on the shopping list.
    expect(plan.shoppingItems).toHaveLength(1);
  });

  it('creates the same documents on the second attempt, even if the first one already wrote something', () => {
    const households = [
      old({
        lists: [{ id: 'l1', name: 'Drugstore', items: [item('Käse/Wurst'), item('100 % juice')] }],
        templates: [{ id: 't1', name: 'Lasagna', items: [item('Pasta sheets')] }],
      }),
    ];
    const first = planImport(households, target, options);
    const again = planImport(households, target, options);
    expect(again.ingredients.map((i) => i.id)).toEqual(first.ingredients.map((i) => i.id));
    for (const { id } of [...first.labels, ...first.lists, ...first.ingredients]) expect(id).toMatch(/^[a-z0-9_-]+$/);

    const afterwards = planImport(
      households,
      {
        labels: [...target.labels, ...first.labels],
        lists: [...target.lists, ...first.lists],
        ingredients: [...target.ingredients, ...first.ingredients],
      },
      options,
    );
    expect(afterwards).toMatchObject({ labels: [], lists: [], listLabels: [], ingredients: [], ingredientLabels: [] });
    expect(afterwards.shoppingItems.map((i) => [i.id, i.ingredientId])).toEqual(
      first.shoppingItems.map((i) => [i.id, i.ingredientId]),
    );
    expect(afterwards.recipes[0].ext).toEqual(first.recipes[0].ext);
  });

  it('merges lists with the same name from several old households', () => {
    const plan = planImport(
      [
        old({ id: 'a', lists: [{ id: 'l1', name: 'Groceries', items: [item('Bread')] }] }),
        old({ id: 'b', lists: [{ id: 'l2', name: 'groceries', items: [item('Bread')] }] }),
      ],
      target,
      options,
    );
    expect(plan.lists).toHaveLength(1);
    expect(plan.ingredients).toHaveLength(1);
    expect(plan.shoppingItems).toHaveLength(2);
  });
});

describe('Finding old households', () => {
  it('reads all fields, the last selected one first and each one once', () => {
    expect(legacyHouseholdIds({ households: ['a', 'b'], current_household: 'b', household_ids: ['a', 'c'], current_household_id: null })).toEqual(['b', 'a', 'c']);
    expect(legacyHouseholdIds(undefined)).toEqual([]);
    expect(legacyHouseholdIds({ households: [] })).toEqual([]);
  });

  afterEach(() => setCurrentLanguage('en'));

  it('names own households and only advises an invitation for others', () => {
    const own = [
      { id: 'home', name: 'Home' },
      { id: 'trip', name: 'Holiday' },
    ];
    expect(importedElsewhereHint(old({}), own)).toBeUndefined();
    expect(importedElsewhereHint(old({ importedInto: ['home', 'foreign'] }), own)).toMatch(/^Already imported into “Home”\./);
    expect(importedElsewhereHint(old({ importedInto: ['home', 'trip'] }), own)).toMatch(/“Home” and “Holiday”/);
    expect(importedElsewhereHint(old({ importedInto: ['foreign'] }), own)).toMatch(/invitation/);
    setCurrentLanguage('de');
    expect(importedElsewhereHint(old({ importedInto: ['home', 'foreign'] }), own)).toMatch(/^Schon in „Home“ übernommen/);
    expect(importedElsewhereHint(old({ importedInto: ['home', 'trip'] }), own)).toMatch(/„Home“ und „Holiday“/);
    expect(importedElsewhereHint(old({ importedInto: ['foreign'] }), own)).toMatch(/einladen/);
  });

  it('describes what can be imported', () => {
    const collection = { id: 'x', name: 'x', items: [] };
    expect(describeLegacyHousehold(old({ lists: [collection, collection], templates: [collection] }))).toBe('2 lists, 1 template');
    expect(describeLegacyHousehold(old({ lists: [collection] }))).toBe('1 list');
    setCurrentLanguage('de');
    expect(describeLegacyHousehold(old({ lists: [collection, collection], templates: [collection] }))).toBe('2 Listen, 1 Vorlage');
    expect(describeLegacyHousehold(old({ lists: [collection] }))).toBe('1 Liste');
  });
});
