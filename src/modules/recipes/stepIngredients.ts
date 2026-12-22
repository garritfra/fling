import type { Ingredient, Recipe, WithId } from '../../../schema';
import { normalizeName } from '../../lib/catalog';
import { parseRecipeLine } from './ingredientLine';

/**
 * Kochmodus: Welche Zutaten gehören zu welchem Schritt?
 * Liefert das Rezept die Verknüpfung mit (`stepIndices`), gilt sie. Sonst wird sie per
 * Namensabgleich im Schritttext ermittelt. Lieber eine Zutat zu viel anzeigen als eine zu wenig.
 */

const STOP_WORDS = new Set<string>([
  ...['und', 'oder', 'mit', 'ohne', 'fur', 'zum', 'zur', 'von', 'aus', 'nach', 'ein', 'eine'],
  ...['the', 'and', 'or', 'of', 'to', 'for', 'with', 'plus'],
]);
// Verglichen wird nach fold(), also ohne Umlaute ("fur", "geschalt").
const ADJECTIVE = /^(?:frisch|gross|klein|fein|grob|gehackt|getrocknet|gemahlen|gerieben|geschalt|fresh|large|small)/;

/** Unregelmäßige Formen kurzer Wörter, die der Präfix-Abgleich nicht erfasst. */
const IRREGULAR: Record<string, string> = { eier: 'ei', eiern: 'ei', eggs: 'egg' };

/** Klein, ohne Umlaute – "Äpfel" und "Apfel" sollen sich treffen. */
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
 * Zwei Wörter treffen sich, wenn sie gleich sind oder das kürzere (ab 4 Buchstaben) am Anfang
 * oder Ende des längeren steht: "Zwiebel"/"Zwiebeln", "Kürbis"/"Hokkaidokürbis", "Knoblauch"/"Knoblauchzehe".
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

/** Pro Schritt die Indizes der Zutaten aus `recipe.ext.ingredients`. */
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
