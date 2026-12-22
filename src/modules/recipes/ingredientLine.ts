import { parseIngredientLine, type ParsedLine } from '../../lib/parseIngredientLine';

/**
 * Zutatenzeilen aus Rezepten: Der gemeinsame Parser zerlegt in Menge, Einheit und Name.
 * Hier werden nur Eigenheiten von Rezeptseiten geglättet ("2 Zehe/n Knoblauch", "ca. 200 g")
 * und aus dem Namen ein Vorschlag für den Katalog abgeleitet ("Zehen Knoblauch" -> "Knoblauch").
 */
export interface RecipeLine extends ParsedLine {
  /** Name ohne Füll- und Zählwörter – Vorschlag für den Katalog-Eintrag. */
  ingredientName: string;
  /** Entferntes Zählwort ("zehe" bei "2 Zehen Knoblauch"), klein geschrieben. */
  countWord?: string;
}

function prepare(raw: string): string {
  return raw
    .replace(/(\p{L})\((?:n|en|e|er|s)\)/gu, '$1') // "Prise(n)" -> "Prise"
    .replace(/(\p{L})\/(?:n|en|e|er|s)(?=\s|$)/gu, '$1') // "Zehe/n" -> "Zehe"
    .replace(/,\s*(?:gestr\.|gestrichene?[rn]?|geh\.|gehäufte?[rn]?)\s+/i, ' ') // "1 TL, gestr. Salz"
    .replace(/^(?:ca\.?|circa|etwa|ungefähr|mind\.|mindestens)\s+(?=\d)/i, '');
}

const SIZE = String.raw`(?:kl\.|gr\.|m\.-?\s?gro(?:ß|ss)e[rsn]?|klein(?:e[rsn]?)?|gro(?:ß|ss)(?:e[rsn]?)?|mittelgro(?:ß|ss)(?:e[rsn]?)?|mittlere[rsn]?)`;
const FILLER = new RegExp(
  String.raw`^(?:etwas|evtl\.?|eventuell|ggf\.?|n\.\s?b\.?|nach belieben|wenig|einige|ein paar|${SIZE})\s+(?=\S)`,
  'i',
);

/** Zählwörter, die keine Einheit des Datenmodells sind. Die Menge bleibt als Stückzahl erhalten. */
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
];

/**
 * Zählwörter für Kleinstmengen, die man so nicht kauft: Aus "2 Zehen Knoblauch" wird auf der
 * Einkaufsliste "Knoblauch", nicht "2 Stk. Knoblauch".
 */
const PORTION_WORDS = new Set([
  ...['zehe', 'zehen', 'scheibe', 'scheiben', 'zweig', 'zweige', 'blatt', 'blätter', 'stiel', 'stiele'],
  ...['handvoll', 'schuss', 'spritzer', 'msp.', 'msp', 'messerspitze', 'messerspitzen', 'tropfen'],
  ...['tasse', 'tassen', 'cup', 'cups', 'clove', 'cloves'],
]);

export function isPortionWord(countWord: string | undefined): boolean {
  return countWord !== undefined && PORTION_WORDS.has(countWord);
}

function ingredientName(name: string): { ingredientName: string; countWord?: string } {
  // "Gemüsebrühe oder -fond" -> "Gemüsebrühe"
  let current = name.split(/\s+(?:oder|or)\s+/i)[0] || name;
  let countWord: string | undefined;
  for (;;) {
    let next = current.replace(FILLER, '');
    const space = next.indexOf(' ');
    const first = space > 0 ? next.slice(0, space).toLowerCase() : '';
    if (COUNT_WORDS.includes(first) && next.slice(space + 1).trim()) {
      countWord ??= first;
      next = next.slice(space + 1).trim();
    }
    if (next === current || !next) return { ingredientName: current, ...(countWord ? { countWord } : {}) };
    current = next;
  }
}

export function parseRecipeLine(raw: string): RecipeLine {
  const parsed = parseIngredientLine(prepare(raw));
  // Zeilen ohne erkennbaren Namen ("200 g") behalten die Originalzeile.
  const name = parsed.name || raw.trim();
  return { ...parsed, name, ...ingredientName(name) };
}
