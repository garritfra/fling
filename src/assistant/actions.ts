import { z } from 'zod';
import { Ingredient, Label, Recipe, ShoppingItem, type WithId } from '../../schema';
import { createIngredient } from '../catalog/api';
import { compareText } from '../i18n/core';
import { findIngredient, normalizeName } from '../lib/catalog';
import { parseIngredientLine } from '../lib/parseIngredientLine';
import { formatAmount } from '../lib/units';
import { addCandidatesToShoppingList } from '../modules/recipes/api';
import { parseDuration } from '../modules/recipes/duration';
import { matchesSearch } from '../modules/recipes/search';
import { shoppingCandidates } from '../modules/recipes/shopping';
import { addShoppingItems, setChecked, type NewShoppingItem } from '../modules/shopping/api';
import { formatTotals, groupByIngredient, type ShoppingGroup } from '../modules/shopping/grouping';
import { AssistantError } from './error';
import { openActiveHousehold, syncWrites, type AssistantHousehold } from './household';

export { AssistantError };

/**
 * What assistants can do in the app. Parameters and results match `BaseAssistantService.kt`.
 * Only actions that are easy to undo in the app; nothing is deleted.
 */

const MAX_RECIPES = 30;

interface Entry {
  id: string;
  name: string;
  amount?: string;
  labels: string[];
}

/** Checks the parameters: they are chosen by a language model. */
function parse<T>(schema: z.ZodType<T>, params: unknown): T {
  const parsed = schema.safeParse(params);
  if (!parsed.success) throw new AssistantError('invalid', z.prettifyError(parsed.error));
  return parsed.data;
}

function labelNames(ingredient: Ingredient | undefined, labels: WithId<Label>[]): string[] {
  return labels.filter((label) => ingredient?.labelIds.includes(label.id)).map((label) => label.name);
}

const amountText = (amount?: number, unit: NonNullable<NewShoppingItem['unit']> = 'stk') =>
  amount === undefined ? {} : { amount: formatAmount(amount, unit) };

async function readCatalog({ read }: AssistantHousehold) {
  const [ingredients, labels] = await Promise.all([read('ingredients', Ingredient), read('labels', Label)]);
  return { ingredients, labels };
}

/** The open entries of the shopping list, grouped as in the app. */
async function openGroups(active: AssistantHousehold) {
  const [{ ingredients, labels }, items] = await Promise.all([
    readCatalog(active),
    active.read('shoppingItems', ShoppingItem),
  ]);
  const groups = groupByIngredient(
    items.filter((item) => !item.checkedAt),
    new Map(ingredients.map((ingredient) => [ingredient.id, ingredient])),
  );
  const toEntry = (group: ShoppingGroup): Entry => {
    const amount = formatTotals(group.totals);
    return {
      id: group.ingredientId,
      name: group.name,
      ...(amount ? { amount } : {}),
      labels: labelNames(group.ingredient, labels),
    };
  };
  return { groups, toEntry };
}

async function findRecipe({ read }: AssistantHousehold, recipeId: string): Promise<WithId<Recipe>> {
  const recipe = (await read('recipes', Recipe)).find((r) => r.id === recipeId);
  if (!recipe) throw new AssistantError('notFound', `There is no recipe with the ID "${recipeId}".`);
  return recipe;
}

const minutesOf = (recipe: Recipe) => {
  const totalMinutes = parseDuration(recipe.totalTime);
  return totalMinutes ? { totalMinutes: Math.round(totalMinutes) } : {};
};

const AddItems = z.object({ items: z.array(z.string()).min(1) });
const CheckOff = z.object({ itemIds: z.array(z.string()).min(1) });
const Search = z.object({ query: z.string().default('') });
const RecipeId = z.object({ recipeId: z.string() });
const RecipeShopping = RecipeId.extend({ servings: z.number().positive().optional() });

export const actions = {
  async addShoppingItems(params: unknown) {
    const lines = parse(AddItems, params).items.map(parseIngredientLine);
    if (lines.some((line) => !line.name)) {
      throw new AssistantError('invalid', 'Every item needs a name, for example "2 l milk". Nothing was added.');
    }
    const active = await openActiveHousehold('shopping');
    const { ingredients, labels } = await readCatalog(active);

    // As in the app: unknown items are created without a label, here once per name.
    const created = new Map<string, string>();
    const added = lines.map(({ name, amount, unit }) => {
      const match = findIngredient(name, ingredients);
      const key = normalizeName(name);
      const ingredientId = match?.id ?? created.get(key) ?? createIngredient(active.household.id, name);
      if (!match) created.set(key, ingredientId);
      return {
        item: { ingredientId, amount, unit },
        entry: {
          id: ingredientId,
          name: match?.name ?? name,
          ...amountText(amount, unit),
          labels: labelNames(match, labels),
        } satisfies Entry,
      };
    });
    addShoppingItems(active.household.id, added.map(({ item }) => item), { type: 'manual' }, active.me.id);
    await syncWrites();
    return { household: active.household.name, items: added.map(({ entry }) => entry) };
  },

  async getShoppingList() {
    const active = await openActiveHousehold('shopping');
    const { groups, toEntry } = await openGroups(active);
    return { household: active.household.name, items: groups.map(toEntry) };
  },

  async checkOffShoppingItems(params: unknown) {
    const itemIds = new Set(parse(CheckOff, params).itemIds);
    const active = await openActiveHousehold('shopping');
    const { groups, toEntry } = await openGroups(active);
    const selected = groups.filter((group) => itemIds.has(group.ingredientId));
    if (selected.length < itemIds.size) {
      const open = new Set(selected.map((group) => group.ingredientId));
      const missing = [...itemIds].filter((id) => !open.has(id)).join(', ');
      throw new AssistantError('notFound', `Not open on the shopping list: ${missing}. Nothing was checked off.`);
    }
    setChecked(active.household.id, selected.flatMap((group) => group.items), true, active.me.id);
    await syncWrites();
    return { household: active.household.name, items: selected.map(toEntry) };
  },

  async searchRecipes(params: unknown) {
    const { query } = parse(Search, params);
    const active = await openActiveHousehold('recipes');
    const [recipes, ingredients] = await Promise.all([
      active.read('recipes', Recipe),
      active.read('ingredients', Ingredient),
    ]);
    const catalog = new Map(ingredients.map((ingredient) => [ingredient.id, ingredient]));
    const matches = recipes
      .filter((recipe) => matchesSearch(recipe, query, catalog))
      .sort((a, b) => compareText(a.name, b.name));
    return {
      recipes: matches
        .slice(0, MAX_RECIPES)
        .map((recipe) => ({ id: recipe.id, name: recipe.name, servings: recipe.ext.servings, ...minutesOf(recipe) })),
      total: matches.length,
    };
  },

  async getRecipe(params: unknown) {
    const { recipeId } = parse(RecipeId, params);
    const recipe = await findRecipe(await openActiveHousehold('recipes'), recipeId);
    return {
      id: recipe.id,
      name: recipe.name,
      servings: recipe.ext.servings,
      ...minutesOf(recipe),
      ...(recipe.description ? { description: recipe.description } : {}),
      ingredients: recipe.recipeIngredient,
      steps: recipe.recipeInstructions.map((step) => step.text),
    };
  },

  /** Without the review step of the app, its defaults apply: everything except pantry items. */
  async addRecipeToShoppingList(params: unknown) {
    const { recipeId, servings: wanted } = parse(RecipeShopping, params);
    const active = await openActiveHousehold('recipes');
    const [recipe, { ingredients, labels }] = await Promise.all([findRecipe(active, recipeId), readCatalog(active)]);
    const servings = wanted ?? recipe.ext.servings;
    const candidates = shoppingCandidates(recipe, servings, ingredients);
    const needed = candidates.filter((candidate) => !candidate.pantryStaple);
    const ids = addCandidatesToShoppingList(active.household.id, [{ recipeId, candidates: needed }], active.me.id);
    await syncWrites();
    return {
      recipe: recipe.name,
      servings,
      added: needed.map((candidate, i): Entry => ({
        id: ids[i],
        name: candidate.name,
        ...amountText(candidate.amount, candidate.unit),
        labels: labelNames(ingredients.find((ingredient) => ingredient.id === candidate.ingredientId), labels),
      })),
      skippedPantryItems: candidates.filter((candidate) => candidate.pantryStaple).map((candidate) => candidate.name),
    };
  },
};

export function isAction(name: string): name is keyof typeof actions {
  return Object.hasOwn(actions, name);
}
