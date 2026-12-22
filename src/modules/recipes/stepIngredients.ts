import type { Ingredient, Recipe, WithId } from '../../../schema';
import { normalizeName } from '../../lib/catalog';
import { parseRecipeLine } from './ingredientLine';

/**
 * Cooking mode: which ingredients belong to which step?
 * If the recipe comes with the links (`stepIndices`), they apply. Otherwise they are determined by
 * matching names in the step text. Better to show one ingredient too many than one too few.
 *
 * Recipes can be in English or German regardless of the app language, so both are always handled.
 */

const STOP_WORDS = new Set<string>([
  ...['und', 'oder', 'mit', 'ohne', 'fur', 'zum', 'zur', 'von', 'aus', 'nach', 'ein', 'eine'],
  ...['the', 'and', 'or', 'of', 'to', 'for', 'with', 'plus', 'an', 'from', 'in'],
]);
// Compared after fold(), so without umlauts ("fur", "geschalt").
const ADJECTIVE = /^(?:frisch|gross|klein|fein|grob|gehackt|getrocknet|gemahlen|gerieben|geschalt|fresh|large|medium|small|chopped|finely|dried|grated|peeled|sliced|minced|ground$)/;

/** Irregular forms of short words that prefix matching does not cover. */
const IRREGULAR: Record<string, string> = { eier: 'ei', eiern: 'ei', eggs: 'egg' };

/** Lowercase and without umlauts, because German plurals often add one. */
function fold(text: string): string {
  return normalizeName(text).replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss');
}

function words(text: string): string[] {
  return fold(text)
    .split(/[^\p{L}]+/u)
    .filter(Boolean)
    .map((word) => IRREGULAR[word] ?? word);
}

/**
 * Two words match if they are equal or if the shorter one (4 letters or more) is at the start or end
 * of the longer one: "onion"/"onions", "corn"/"peppercorn".
 */
function wordsMatch(a: string, b: string): boolean {
  if (a === b) return true;
  const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
  return shorter.length >= 4 && (longer.startsWith(shorter) || longer.endsWith(shorter));
}

function keywords(names: string[]): string[] {
  const all = names.flatMap(words).filter((word) => word.length >= 2 && !STOP_WORDS.has(word) && !ADJECTIVE.test(word));
  return [...new Set(all)];
}

/** For each step, the indices of the ingredients from `recipe.ext.ingredients`. */
export function ingredientsByStep(
  recipe: Pick<Recipe, 'recipeInstructions' | 'ext'>,
  catalog: WithId<Ingredient>[],
): number[][] {
  const { ingredients } = recipe.ext;
  const steps = recipe.recipeInstructions;

  if (ingredients.some((ingredient) => ingredient.stepIndices !== undefined)) {
    return steps.map((_, step) =>
      ingredients.flatMap((ingredient, index) => (ingredient.stepIndices?.includes(step) ? [index] : [])),
    );
  }

  const byId = new Map(catalog.map((entry) => [entry.id, entry]));
  const keywordsPerIngredient = ingredients.map((ingredient) => {
    const entry = byId.get(ingredient.ingredientId);
    return keywords([parseRecipeLine(ingredient.raw).ingredientName, ...(entry ? [entry.name, ...entry.aliases] : [])]);
  });

  return steps.map((step) => {
    const stepWords = [...new Set(words(step.text))];
    return keywordsPerIngredient.flatMap((ingredientKeywords, index) =>
      ingredientKeywords.some((keyword) => stepWords.some((word) => wordsMatch(keyword, word))) ? [index] : [],
    );
  });
}
