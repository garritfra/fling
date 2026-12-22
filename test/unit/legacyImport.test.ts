import { describe, expect, it } from 'vitest';
import { Recipe, ShoppingItem, type Ingredient, type Label, type List, type WithId } from '../../schema';
import { newIngredient } from '../../src/lib/catalog';
import { describeLegacyHousehold, importedElsewhereHint, legacyHouseholdIds, type LegacyHousehold } from '../../src/legacy/data';
import { planImport, type ImportTarget } from '../../src/legacy/plan';

const ts = (ms: number) => ({ toMillis: () => ms });
const options = { personId: 'garrit', timestamp: ts };

const target: ImportTarget = {
  labels: [
    { id: 'drogerie', name: 'Drogerie', createdAt: ts(0) },
    { id: 'kuehlregal', name: 'Kühlregal', createdAt: ts(1) },
  ] satisfies WithId<Label>[],
  lists: [{ id: 'supermarkt', name: 'Supermarkt', labelIds: ['kuehlregal'], createdAt: ts(0) }] satisfies WithId<List>[],
  ingredients: [{ id: 'milk', ...newIngredient('Milch', ['kuehlregal']) }] satisfies WithId<Ingredient>[],
};

let nextId = 0;
const item = (text: string, { checked = false, tags = [] as string[] } = {}) => ({ id: `i${nextId++}`, text, checked, tags });
const old = (parts: Partial<LegacyHousehold>): LegacyHousehold => ({
  id: 'old',
  name: 'Zuhause',
  importedInto: [],
  lists: [],
  templates: [],
  ...parts,
});

describe('Übernahme alter Listen', () => {
  it('macht aus einer Liste Label und Liste, aus offenen Einträgen Artikel auf der Einkaufsliste', () => {
    const plan = planImport(
      [old({ lists: [{ id: 'l1', name: 'dm', items: [item('2 Zahnbürsten'), item('Seife', { checked: true })] }] })],
      target,
      options,
    );
    expect(plan.labels.map((l) => l.name)).toEqual(['dm']);
    expect(plan.lists).toMatchObject([{ name: 'dm', labelIds: [plan.labels[0].id] }]);
    expect(plan.ingredients.map((i) => [i.name, i.labelIds])).toEqual([
      ['Zahnbürsten', [plan.labels[0].id]],
      ['Seife', [plan.labels[0].id]],
    ]);
    // Erledigtes wird nur Artikel.
    expect(plan.shoppingItems).toMatchObject([{ ingredientId: plan.ingredients[0].id, amount: 2, unit: 'stk', createdBy: 'garrit' }]);
    plan.shoppingItems.forEach((entry) => expect(ShoppingItem.safeParse(entry).success).toBe(true));
  });

  it('verwendet vorhandene Labels, Listen und Artikel weiter', () => {
    const plan = planImport(
      [
        old({
          lists: [
            { id: 'l1', name: 'drogerie ', items: [item('milch')] },
            { id: 'l2', name: 'Supermarkt', items: [item('Milch')] },
          ],
        }),
      ],
      target,
      options,
    );
    expect(plan.labels.map((l) => l.name)).toEqual(['Supermarkt']);
    expect(plan.lists).toMatchObject([{ name: 'drogerie', labelIds: ['drogerie'] }]);
    expect(plan.listLabels).toEqual([{ listId: 'supermarkt', labelIds: [plan.labels[0].id] }]);
    expect(plan.ingredients).toEqual([]);
    expect(plan.ingredientLabels).toEqual([{ ingredientId: 'milk', labelIds: ['drogerie', plan.labels[0].id] }]);
  });

  it('behält leere Listen und legt für „Alle“ keine zweite Liste an', () => {
    const plan = planImport(
      [old({ lists: [{ id: 'l1', name: 'Baumarkt', items: [] }, { id: 'l2', name: 'Alle', items: [item('Brot')] }] })],
      target,
      options,
    );
    expect(plan.lists.map((l) => l.name)).toEqual(['Baumarkt']);
    expect(plan.shoppingItems).toHaveLength(1);
  });

  it('verliert keinen Text, den der Parser als Zusatz abtrennt', () => {
    const texts = ['Brot, Butter', 'Käse (gerieben)', '12', '200 g Mehl, Type 405'];
    const plan = planImport([old({ lists: [{ id: 'l', name: 'L', items: texts.map((t) => item(t)) }] })], target, options);
    expect(plan.ingredients.map((i) => i.name).sort()).toEqual(['12', 'Brot, Butter', 'Käse, gerieben', 'Mehl, Type 405']);
  });

  it('macht aus Tags Labels, aber nicht aus dem Namen einer angewendeten Vorlage', () => {
    const plan = planImport(
      [
        old({
          lists: [{ id: 'l1', name: 'dm', items: [item('Nudeln', { tags: ['Lasagne', 'Vorrat', ' '] })] }],
          templates: [{ id: 't1', name: 'Lasagne', items: [] }],
        }),
      ],
      target,
      options,
    );
    expect(plan.labels.map((l) => l.name)).toEqual(['dm', 'Vorrat']);
    expect(plan.ingredients[0].labelIds).toEqual(plan.labels.map((l) => l.id));
  });

  it('macht aus einer Vorlage ein gültiges Rezept mit denselben Artikeln', () => {
    const plan = planImport(
      [
        old({
          lists: [{ id: 'l1', name: 'dm', items: [item('Hackfleisch')] }],
          templates: [{ id: 't1', name: 'Lasagne', items: [item('500 g Hackfleisch', { tags: ['Fleisch'] }), item('Milch')] }],
        }),
      ],
      target,
      options,
    );
    const [recipe] = plan.recipes;
    expect(Recipe.safeParse(recipe).success).toBe(true);
    expect(recipe).toMatchObject({ id: 'legacy-t1', name: 'Lasagne', recipeIngredient: ['500 g Hackfleisch', 'Milch'] });
    const [meat] = plan.ingredients;
    expect(recipe.ext.ingredients).toEqual([
      { raw: '500 g Hackfleisch', ingredientId: meat.id, amount: 500, unit: 'g' },
      { raw: 'Milch', ingredientId: 'milk' },
    ]);
    expect(plan.ingredients).toHaveLength(1);
    expect(meat.labelIds).toEqual(plan.labels.map((l) => l.id));
    // Vorlagen landen nicht auf der Einkaufsliste.
    expect(plan.shoppingItems).toHaveLength(1);
  });

  it('erzeugt beim zweiten Versuch dieselben Dokumente, auch wenn der erste schon etwas geschrieben hat', () => {
    const households = [
      old({
        lists: [{ id: 'l1', name: 'dm', items: [item('Käse/Wurst'), item('100 % Saft')] }],
        templates: [{ id: 't1', name: 'Lasagne', items: [item('Nudelplatten')] }],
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

  it('führt gleichnamige Listen aus mehreren alten Haushalten zusammen', () => {
    const plan = planImport(
      [
        old({ id: 'a', lists: [{ id: 'l1', name: 'Einkauf', items: [item('Brot')] }] }),
        old({ id: 'b', lists: [{ id: 'l2', name: 'einkauf', items: [item('Brot')] }] }),
      ],
      target,
      options,
    );
    expect(plan.lists).toHaveLength(1);
    expect(plan.ingredients).toHaveLength(1);
    expect(plan.shoppingItems).toHaveLength(2);
  });
});

describe('Alte Haushalte finden', () => {
  it('liest alle Felder, den zuletzt gewählten zuerst und jeden einmal', () => {
    expect(legacyHouseholdIds({ households: ['a', 'b'], current_household: 'b', household_ids: ['a', 'c'], current_household_id: null })).toEqual(['b', 'a', 'c']);
    expect(legacyHouseholdIds(undefined)).toEqual([]);
    expect(legacyHouseholdIds({ households: [] })).toEqual([]);
  });

  it('nennt eigene Haushalte beim Namen und rät nur bei fremden zur Einladung', () => {
    const own = [
      { id: 'home', name: 'Zuhause' },
      { id: 'trip', name: 'Urlaub' },
    ];
    expect(importedElsewhereHint(old({}), own)).toBeUndefined();
    expect(importedElsewhereHint(old({ importedInto: ['home', 'foreign'] }), own)).toMatch(/^Schon in „Zuhause“ übernommen/);
    expect(importedElsewhereHint(old({ importedInto: ['home', 'trip'] }), own)).toMatch(/„Zuhause“ und „Urlaub“/);
    expect(importedElsewhereHint(old({ importedInto: ['foreign'] }), own)).toMatch(/einladen/);
  });

  it('beschreibt, was sich übernehmen lässt', () => {
    const collection = { id: 'x', name: 'x', items: [] };
    expect(describeLegacyHousehold(old({ lists: [collection, collection], templates: [collection] }))).toBe('2 Listen, 1 Vorlage');
    expect(describeLegacyHousehold(old({ lists: [collection] }))).toBe('1 Liste');
  });
});
