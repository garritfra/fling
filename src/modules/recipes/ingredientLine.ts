import { parseIngredientLine, type ParsedLine } from '../../lib/parseIngredientLine';

/**
 * Ingredient lines from recipes: the shared parser splits them into amount, unit and name.
 * This file only smooths out quirks of recipe pages ("approx. 200 g", "1 heaped tsp") and derives a
 * suggestion for the catalog from the name ("cloves of garlic" -> "garlic").
 *
 * English and German are always both understood, because recipes are imported from sites in either
 * language.
 */
export interface RecipeLine extends ParsedLine {
  /** Name without filler and count words, the suggestion for the catalog entry. */
  ingredientName: string;
  /** The count word that was removed ("cloves" in "2 cloves of garlic"), in lowercase. */
  countWord?: string;
}

function prepare(raw: string): string {
  return raw
    .replace(/(\p{L})\((?:n|en|e|er|s)\)/gu, '$1') // "Prise(n)" -> "Prise"
    .replace(/(\p{L})\/(?:n|en|e|er|s)(?=\s|$)/gu, '$1') // "Zehe/n" -> "Zehe"
    .replace(/,\s*(?:gestr\.|gestrichene?[rn]?|geh\.|gehäufte?[rn]?)\s+/i, ' ') // "1 TL, gestr. Salz"
    .replace(/^(?:ca\.?|circa|etwa|ungefähr|mind\.|mindestens|about|around|approx\.?|approximately|at least)\s+(?=\d)/i, '')
    .replace(/^(\S+)\s+(?:heaped|heaping|level|rounded)\s+/i, '$1 '); // "1 heaped tsp salt"
}

const SIZE = String.raw`(?:kl\.|gr\.|m\.-?\s?gro(?:ß|ss)e[rsn]?|klein(?:e[rsn]?)?|gro(?:ß|ss)(?:e[rsn]?)?|mittelgro(?:ß|ss)(?:e[rsn]?)?|mittlere[rsn]?|(?:small|medium|large)(?:[- ]sized)?)`;
const FILLER = new RegExp(
  String.raw`^(?:etwas|evtl\.?|eventuell|ggf\.?|n\.\s?b\.?|nach belieben|wenig|einige|ein paar|some|a few|a little|optional|${SIZE})\s+(?=\S)`,
  'i',
);

/** Count words that are not a unit of the data model. The amount is kept as a number of pieces. */
const COUNT_WORDS = [
  'zehe',
  'zehen',
  'würfel',
  'tasse',
  'tassen',
  'glas',
  'gläser',
  'becher',
  'scheibe',
  'scheiben',
  'stange',
  'stangen',
  'zweig',
  'zweige',
  'blatt',
  'blätter',
  'stiel',
  'stiele',
  'kopf',
  'köpfe',
  'knolle',
  'knollen',
  'handvoll',
  'tüte',
  'tüten',
  'flasche',
  'flaschen',
  'beutel',
  'schuss',
  'spritzer',
  'msp.',
  'msp',
  'messerspitze',
  'messerspitzen',
  'tropfen',
  'stück',
  'stücke',
  'kugel',
  'kugeln',
  'topf',
  'töpfe',
  'rolle',
  'rollen',
  'tafel',
  'tafeln',
  'cup',
  'cups',
  'clove',
  'cloves',
  ...['slice', 'slices', 'sprig', 'sprigs', 'leaf', 'leaves', 'stalk', 'stalks', 'stick', 'sticks', 'head', 'heads'],
  ...['handful', 'handfuls', 'dash', 'dashes', 'splash', 'splashes', 'drop', 'drops', 'cube', 'cubes'],
  ...['bag', 'bags', 'bottle', 'bottles', 'jar', 'jars', 'glass', 'glasses'],
];

/**
 * Count words for small portions that are not bought like this: "2 cloves of garlic" becomes "garlic"
 * on the shopping list, not "2 pcs. garlic".
 */
const PORTION_WORDS = new Set([
  ...['zehe', 'zehen', 'scheibe', 'scheiben', 'zweig', 'zweige', 'blatt', 'blätter', 'stiel', 'stiele'],
  ...['handvoll', 'schuss', 'spritzer', 'msp.', 'msp', 'messerspitze', 'messerspitzen', 'tropfen'],
  ...['tasse', 'tassen', 'cup', 'cups', 'clove', 'cloves', 'slice', 'slices', 'sprig', 'sprigs', 'leaf', 'leaves'],
  ...['handful', 'handfuls', 'dash', 'dashes', 'splash', 'splashes', 'drop', 'drops'],
]);

export function isPortionWord(countWord: string | undefined): boolean {
  return countWord !== undefined && PORTION_WORDS.has(countWord);
}

function ingredientName(name: string): { ingredientName: string; countWord?: string } {
  // "vegetable broth or stock" -> "vegetable broth", "salt to taste" -> "salt"
  let current = name.split(/\s+(?:oder|or|to taste)(?:\s+|$)/i)[0] || name;
  let countWord: string | undefined;
  for (;;) {
    let next = current.replace(FILLER, '');
    const space = next.indexOf(' ');
    const first = space > 0 ? next.slice(0, space).toLowerCase() : '';
    if (COUNT_WORDS.includes(first) && next.slice(space + 1).trim()) {
      countWord ??= first;
      next = next.slice(space + 1).trim().replace(/^of\s+(?=\S)/i, '');
    }
    if (next === current || !next) return { ingredientName: current, ...(countWord ? { countWord } : {}) };
    current = next;
  }
}

export function parseRecipeLine(raw: string): RecipeLine {
  const parsed = parseIngredientLine(prepare(raw));
  // Lines without a recognizable name ("200 g") keep the original line.
  const name = parsed.name || raw.trim();
  return { ...parsed, name, ...ingredientName(name) };
}
