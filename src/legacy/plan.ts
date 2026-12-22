import type { Ingredient, Label, List, Recipe, ShoppingItem, TimestampLike, WithId } from '../../schema';
import { currentLanguage } from '../i18n/core';
import { de } from '../i18n/de';
import { en } from '../i18n/en';
import { findIngredient, newIngredient, normalizeName } from '../lib/catalog';
import { parseIngredientLine } from '../lib/parseIngredientLine';
import { buildRecipe, emptyRecipe, lineFromText, newIngredients } from '../modules/recipes/editor';
import type { LegacyHousehold } from './data';

/**
 * What old lists and templates become in the new household:
 *
 *   list           -> label and list with its name
 *   open entry     -> item with this label, plus an entry on the shopping list
 *   checked entry  -> only the item
 *   tag            -> another label
 *   template       -> recipe without steps
 *
 * Existing labels, lists and items are recognized by name and reused. New documents get IDs that only
 * depend on their content: if the import is interrupted, the next attempt writes the same documents
 * instead of duplicates.
 */
export interface ImportPlan {
  labels: WithId<Label>[];
  lists: WithId<List>[];
  /** Existing lists that gain labels. */
  listLabels: { listId: string; labelIds: string[] }[];
  ingredients: WithId<Ingredient>[];
  /** Existing items that gain labels. */
  ingredientLabels: { ingredientId: string; labelIds: string[] }[];
  shoppingItems: WithId<ShoppingItem>[];
  recipes: WithId<Recipe>[];
}

export interface ImportTarget {
  labels: WithId<Label>[];
  lists: WithId<List>[];
  ingredients: WithId<Ingredient>[];
}

/** An ID from a name, only with characters that stay unchanged in Firestore paths and routes. */
const idFor = (name: string) =>
  `legacy-${normalizeName(name).replace(/[^a-z0-9]/gu, (char) => `_${char.codePointAt(0)?.toString(16)}`)}`;

const byText = (a: { text: string }, b: { text: string }) => a.text.localeCompare(b.text, currentLanguage());

/** "All" is built in. The old list may have been named in any language, whatever the app is set to now. */
const builtInNames = [en, de].map((texts) => normalizeName(texts['list.all']));

/**
 * Name and amount of an old entry. The parser splits off notes ("bread, butter", "cheese (grated)");
 * the old lists only knew text, so here they stay part of the name.
 */
function parseItem(text: string) {
  const { name, note, amount, unit } = parseIngredientLine(text);
  const fullName = [name, note].filter(Boolean).join(', ');
  return fullName ? { name: fullName, amount, unit } : { name: text.trim() };
}

export function planImport(
  households: LegacyHousehold[],
  target: ImportTarget,
  { personId, timestamp }: { personId: string; timestamp: (index: number) => TimestampLike },
): ImportPlan {
  const plan: ImportPlan = {
    labels: [],
    lists: [],
    listLabels: [],
    ingredients: [],
    ingredientLabels: [],
    shoppingItems: [],
    recipes: [],
  };
  // Ascending timestamps keep the order wherever documents are sorted by creation.
  let created = 0;
  const now = () => timestamp(created++);

  const catalog = [...target.ingredients];
  /** Labels an item gains through the import. */
  const gained = new Map<string, Set<string>>();

  function labelFor(name: string): string {
    const wanted = normalizeName(name);
    const existing = [...target.labels, ...plan.labels].find((label) => normalizeName(label.name) === wanted);
    if (existing) return existing.id;
    const label = { id: idFor(name), name: name.trim(), createdAt: now() };
    plan.labels.push(label);
    return label.id;
  }

  function addToList(name: string, labelId: string) {
    const wanted = normalizeName(name);
    // The built-in list contains every label on its own.
    if (builtInNames.includes(wanted)) return;
    if (plan.lists.some((list) => normalizeName(list.name) === wanted)) return;
    const existing = target.lists.find((list) => normalizeName(list.name) === wanted);
    if (!existing) plan.lists.push({ id: idFor(name), name: name.trim(), labelIds: [labelId], createdAt: now() });
    else if (!existing.labelIds.includes(labelId)) plan.listLabels.push({ listId: existing.id, labelIds: [labelId] });
  }

  function ingredientFor(name: string): string {
    const existing = findIngredient(name, catalog);
    if (existing) return existing.id;
    const ingredient = { id: idFor(name), ...newIngredient(name) };
    catalog.push(ingredient);
    plan.ingredients.push(ingredient);
    return ingredient.id;
  }

  function addLabels(ingredientId: string, labelIds: string[]) {
    gained.set(ingredientId, new Set([...(gained.get(ingredientId) ?? []), ...labelIds]));
  }

  for (const household of households) {
    // When a template was applied, the old app added its name as a tag. That is now the recipe.
    const templateNames = new Set(household.templates.map((template) => normalizeName(template.name)));
    const tagLabels = (tags: string[]) =>
      tags.filter((tag) => tag.trim() && !templateNames.has(normalizeName(tag))).map(labelFor);

    for (const list of household.lists) {
      const labelId = labelFor(list.name);
      addToList(list.name, labelId);
      for (const item of [...list.items].sort(byText)) {
        const { name, amount, unit } = parseItem(item.text);
        const ingredientId = ingredientFor(name);
        addLabels(ingredientId, [labelId, ...tagLabels(item.tags)]);
        if (item.checked) continue;
        plan.shoppingItems.push({
          id: `legacy-${item.id}`,
          ingredientId,
          ...(amount !== undefined ? { amount, unit } : {}),
          source: { type: 'manual' },
          checkedAt: null,
          createdAt: now(),
          createdBy: personId,
        });
      }
    }

    for (const template of household.templates) {
      const items = [...template.items].sort(byText);
      const lines = items.map((item) => lineFromText(item.text, catalog));
      const createdIds = new Map(newIngredients(lines).map((name) => [normalizeName(name), ingredientFor(name)]));
      const recipe = buildRecipe(
        emptyRecipe,
        { name: template.name, servings: emptyRecipe.ext.servings, source: '', note: '', steps: [], lines },
        createdIds,
      );
      recipe.ext.ingredients.forEach((entry, index) => addLabels(entry.ingredientId, tagLabels(items[index].tags)));
      plan.recipes.push({ ...recipe, id: `legacy-${template.id}`, createdAt: now() });
    }
  }

  // New items have their labels from the start, existing ones only gain the missing ones.
  plan.ingredients = plan.ingredients.map((ingredient) => ({
    ...ingredient,
    labelIds: [...(gained.get(ingredient.id) ?? [])],
  }));
  for (const ingredient of target.ingredients) {
    const labelIds = [...(gained.get(ingredient.id) ?? [])].filter((id) => !ingredient.labelIds.includes(id));
    if (labelIds.length > 0) plan.ingredientLabels.push({ ingredientId: ingredient.id, labelIds });
  }
  return plan;
}
