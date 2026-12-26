import type { Recipe, SchemaOrgRecipe, SharedRecipe } from '../../../schema';
import type { Language } from '../../i18n/core';
import { normalizeName } from '../../lib/catalog';

/** What a shared recipe consists of. Pure logic, also used by the Cloud Functions. */

/**
 * Whether the recipe comes from another website. Its text belongs to someone else, so the public page only shows the
 * ingredients and leads there for the rest.
 */
export function isFromWebsite(recipe: Pick<SchemaOrgRecipe, 'isBasedOn'>): boolean {
  return /^https?:\/\//i.test(recipe.isBasedOn ?? '');
}

/** What the public page shows: nothing about the household, and no image, because those are never the user's own. */
export function toSharedRecipe(recipe: Recipe, language: Language): SharedRecipe {
  const { name, description, totalTime, isBasedOn } = recipe;
  const foreign = isFromWebsite(recipe);
  return {
    name,
    ...(description && !foreign ? { description } : {}),
    ...(totalTime ? { totalTime } : {}),
    servings: recipe.ext.servings,
    ingredients: recipe.ext.ingredients.map((entry) => entry.raw),
    steps: foreign ? [] : recipe.recipeInstructions.map((step) => step.text),
    ...(isBasedOn ? { source: isBasedOn } : {}),
    language,
  };
}

/** Whether the page keeps to the limits in `firestore.rules`. */
export function fitsOnPage({ name, description = '', totalTime = '', source = '', ingredients, steps }: SharedRecipe): boolean {
  return (
    name.length <= 500 &&
    description.length <= 10_000 &&
    totalTime.length <= 50 &&
    source.length <= 2_000 &&
    ingredients.length <= 300 &&
    steps.length <= 300
  );
}

export function fromSharedRecipe(shared: SharedRecipe): SchemaOrgRecipe {
  const { name, description, totalTime, servings, ingredients, steps, source } = shared;
  return {
    '@context': 'https://schema.org',
    '@type': 'Recipe',
    name,
    ...(description ? { description } : {}),
    recipeYield: String(servings),
    ...(totalTime ? { totalTime } : {}),
    recipeIngredient: ingredients,
    recipeInstructions: steps.map((text) => ({ '@type': 'HowToStep', text })),
    ...(source ? { isBasedOn: source } : {}),
  };
}

/**
 * The household's own copy of a shared recipe: the original, or one saved before. The name alone is not enough, because
 * two families can have different pancakes.
 */
export function findSaved<R extends Recipe>(id: string, shared: SharedRecipe, recipes: R[]): R | undefined {
  const sameLines = (recipe: Recipe) =>
    recipe.ext.ingredients.length === shared.ingredients.length &&
    recipe.ext.ingredients.every((entry, index) => entry.raw.trim() === shared.ingredients[index].trim());
  return (
    recipes.find((recipe) => recipe.share?.id === id) ??
    recipes.find((recipe) => normalizeName(recipe.name) === normalizeName(shared.name) && sameLines(recipe)) ??
    recipes.find((recipe) => isFromWebsite(recipe) && recipe.isBasedOn === shared.source)
  );
}
