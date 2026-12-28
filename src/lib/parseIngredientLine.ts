import type { Unit } from '../../schema';
import { toBaseUnit } from './units';

/**
 * Shared parser for free-text lines ("2 l milk", "1 bunch of parsley", "500g flour (wholemeal)").
 * Used by the shopping list and by recipes.
 *
 * English and German units are always both understood, whatever the app language: a household can
 * mix languages, and imported recipes come in either one.
 *
 * Amounts are returned in the base unit (kg -> g, l -> ml).
 * An amount without a unit ("3 eggs") is interpreted as pieces.
 */
export interface ParsedLine {
  amount?: number;
  unit?: Unit;
  name: string;
  /** Text in parentheses, also if they are not closed (yet), or after the first comma ("finely chopped"). */
  note?: string;
}

/** Spellings -> unit. `factor` converts non-standard units (cl, oz) to the target unit. */
const unitSynonyms: Record<string, { unit: Unit; factor?: number }> = {
  g: { unit: 'g' },
  gr: { unit: 'g' },
  gramm: { unit: 'g' },
  kg: { unit: 'kg' },
  kilo: { unit: 'kg' },
  kilogramm: { unit: 'kg' },
  ml: { unit: 'ml' },
  milliliter: { unit: 'ml' },
  cl: { unit: 'ml', factor: 10 },
  dl: { unit: 'ml', factor: 100 },
  l: { unit: 'l' },
  ltr: { unit: 'l' },
  liter: { unit: 'l' },
  stk: { unit: 'stk' },
  stck: { unit: 'stk' },
  st: { unit: 'stk' },
  'stück': { unit: 'stk' },
  x: { unit: 'stk' },
  bund: { unit: 'bund' },
  bd: { unit: 'bund' },
  dose: { unit: 'dose' },
  dosen: { unit: 'dose' },
  ds: { unit: 'dose' },
  packung: { unit: 'packung' },
  packungen: { unit: 'packung' },
  pck: { unit: 'packung' },
  pkg: { unit: 'packung' },
  pack: { unit: 'packung' },
  'päckchen': { unit: 'packung' },
  el: { unit: 'el' },
  'esslöffel': { unit: 'el' },
  'eßlöffel': { unit: 'el' },
  tbsp: { unit: 'el' },
  tl: { unit: 'tl' },
  'teelöffel': { unit: 'tl' },
  tsp: { unit: 'tl' },
  prise: { unit: 'prise' },
  prisen: { unit: 'prise' },
  gram: { unit: 'g' },
  grams: { unit: 'g' },
  kilogram: { unit: 'kg' },
  kilograms: { unit: 'kg' },
  kilos: { unit: 'kg' },
  oz: { unit: 'g', factor: 28.35 },
  ounce: { unit: 'g', factor: 28.35 },
  ounces: { unit: 'g', factor: 28.35 },
  lb: { unit: 'g', factor: 453.6 },
  lbs: { unit: 'g', factor: 453.6 },
  pound: { unit: 'g', factor: 453.6 },
  pounds: { unit: 'g', factor: 453.6 },
  milliliters: { unit: 'ml' },
  millilitre: { unit: 'ml' },
  millilitres: { unit: 'ml' },
  liters: { unit: 'l' },
  litre: { unit: 'l' },
  litres: { unit: 'l' },
  pc: { unit: 'stk' },
  pcs: { unit: 'stk' },
  piece: { unit: 'stk' },
  pieces: { unit: 'stk' },
  bunch: { unit: 'bund' },
  bunches: { unit: 'bund' },
  can: { unit: 'dose' },
  cans: { unit: 'dose' },
  tin: { unit: 'dose' },
  tins: { unit: 'dose' },
  packs: { unit: 'packung' },
  package: { unit: 'packung' },
  packages: { unit: 'packung' },
  packet: { unit: 'packung' },
  packets: { unit: 'packung' },
  tbsps: { unit: 'el' },
  tablespoon: { unit: 'el' },
  tablespoons: { unit: 'el' },
  tsps: { unit: 'tl' },
  teaspoon: { unit: 'tl' },
  teaspoons: { unit: 'tl' },
  pinch: { unit: 'prise' },
  pinches: { unit: 'prise' },
};

const unicodeFractions: Record<string, string> = {
  '½': '1/2',
  '⅓': '1/3',
  '⅔': '2/3',
  '¼': '1/4',
  '¾': '3/4',
  '⅛': '1/8',
};

// Single number: "2", "1,5", "1.5", "1/2", "1 1/2"
const NUM = String.raw`\d+\s+\d+/\d+|\d+/\d+|\d+(?:[.,]\d+)?`;
// Optional range: "2-3", "2 – 3", "2 to 3", "2 bis 3" (the upper limit counts)
const QUANTITY = String.raw`(${NUM})(?:\s*(?:-|–|bis|to)\s*(${NUM}))?`;
// Unit: letters, optionally with a period ("Pck.", "pcs.")
const UNIT = String.raw`([a-zäöüß]+\.?)`;

const leading = new RegExp(String.raw`^${QUANTITY}(\s*)(?:${UNIT}(?=\s|$))?\s*(.*)$`, 'iu');
const trailing = new RegExp(String.raw`^(.*?)\s+${QUANTITY}\s*(?:${UNIT})?$`, 'iu');

function parseNumber(token: string): number {
  const t = token.trim();
  const mixed = t.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const fraction = t.match(/^(\d+)\/(\d+)$/);
  if (fraction) return Number(fraction[1]) / Number(fraction[2]);
  return Number(t.replace(',', '.'));
}

function lookupUnit(token: string | undefined): { unit: Unit; factor?: number } | undefined {
  if (!token) return undefined;
  return unitSynonyms[token.toLowerCase().replace(/\.$/, '')];
}

function splitNote(rest: string): { name: string; note?: string } {
  // Not the decimal comma in "Milch 3,5 %".
  const comma = rest.search(/,(?!\d)/);
  if (comma < 0) return { name: rest.trim() };
  const note = rest.slice(comma + 1).trim();
  return { name: rest.slice(0, comma).trim(), ...(note ? { note } : {}) };
}

function finish(quantity: string, upper: string | undefined, unitToken: string | undefined, rest: string): ParsedLine | undefined {
  const raw = parseNumber(upper ?? quantity);
  if (!Number.isFinite(raw) || raw <= 0) return undefined;
  const found = lookupUnit(unitToken);
  // A word after the number that is not a unit belongs to the name ("3 eggs").
  // "2 cans of tomatoes": the "of" after a unit does not.
  const restWithWord = found ? rest.replace(/^of\s+/i, '') : unitToken ? `${unitToken} ${rest}` : rest;
  const { name, note } = splitNote(restWithWord);
  const base = toBaseUnit(raw * (found?.factor ?? 1), found?.unit ?? 'stk');
  return { amount: base.amount, unit: base.unit, name, ...(note ? { note } : {}) };
}

export function parseIngredientLine(input: string): ParsedLine {
  // The parentheses come first, so that the amount is also found in front of them: "milk 2 l (lactose-free)".
  const notes: string[] = [];
  const line = input.replace(/\(([^)]*)(?:\)|$)/g, (_, inner: string) => {
    notes.push(inner.replace(/\s+/g, ' ').trim());
    return ' ';
  });
  const parsed = parseWithoutParentheses(line);
  const note = [...notes, parsed.note].filter(Boolean).join(', ');
  return note ? { ...parsed, note } : parsed;
}

function parseWithoutParentheses(input: string): ParsedLine {
  let line = input.trim().replace(/\s+/g, ' ');
  for (const [symbol, replacement] of Object.entries(unicodeFractions)) {
    line = line.replace(new RegExp(String.raw`(\d)?\s*${symbol}`, 'g'), (_, whole?: string) =>
      whole ? `${whole} ${replacement}` : replacement,
    );
  }

  const lead = line.match(leading);
  // "7up": a word attached to the number that is not a unit -> the whole line is the name.
  const glued = lead && lead[4] && lead[3] === '' && !lookupUnit(lead[4]);
  if (lead && !glued) {
    const result = finish(lead[1], lead[2], lead[4], lead[5]);
    if (result) return result;
  }

  // "milk 2 l", "eggs 10"
  const trail = line.match(trailing);
  if (trail && trail[1].trim()) {
    const unitToken = trail[4];
    if (!unitToken || lookupUnit(unitToken)) {
      const result = finish(trail[2], trail[3], unitToken, trail[1]);
      if (result) return result;
    }
  }

  return splitNote(line);
}

/**
 * Only an amount, without a name: "2 l", "300 g", "3", "1.5 kg". For fields that change the amount
 * of an existing entry. Empty text means "no amount"; `undefined` means it could not be read.
 */
export function parseAmount(text: string): { amount?: number; unit?: Unit } | undefined {
  if (!text.trim()) return {};
  // Goes through the shared parser with a placeholder as the name: if exactly the placeholder is
  // left over, the rest was purely an amount.
  const parsed = parseIngredientLine(`${text.trim()} item`);
  if (parsed.amount === undefined || parsed.name !== 'item' || parsed.note) return undefined;
  return { amount: parsed.amount, unit: parsed.unit };
}
