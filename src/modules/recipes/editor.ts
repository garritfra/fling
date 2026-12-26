import type { Ingredient, Recipe, RecipeDraft, Unit, WithId } from '../../../schema';
import { compareText, type Language } from '../../i18n/core';
import { findIngredient, normalizeName } from '../../lib/catalog';
import { formatAmount } from '../../lib/units';
import { parseDuration, toIsoDuration } from './duration';
import { parseRecipeLine } from './ingredientLine';

/**
 * State of the recipe form. The same form reviews imported drafts, creates recipes by hand and edits
 * saved ones.
 *
 * An ingredient line is free text as on the shopping list ("200 g flour"). Amount and item are derived
 * from it; nothing has to be assigned by hand. New items are only created in the catalog on save,
 * without a label and not as pantry items: the app does not guess.
 */

export type EditorTarget = { type: 'existing'; ingredientId: string } | { type: 'new'; name: string };

export interface EditorLine {
  raw: string;
  /** For the base servings, in the base unit. */
  amount?: number;
  unit?: Unit;
  stepIndices?: number[];
  target: EditorTarget;
  /** Fields of the stored line that only a newer version of the app knows. */
  unknown?: object;
}

/** Fields the form starts from: a draft, a saved recipe or an empty one. */
export type EditorBase = RecipeDraft['recipe'];

export const emptyRecipe: EditorBase = {
  '@context': 'https://schema.org',
  '@type': 'Recipe',
  name: '',
  recipeIngredient: [],
  recipeInstructions: [],
  ext: { servings: 2, ingredients: [] },
};

function cleanName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

/** Target for an item name: a catalog match wins, otherwise it becomes a new item. */
export function targetForName(name: string, catalog: WithId<Ingredient>[]): EditorTarget {
  const cleaned = cleanName(name);
  const match = findIngredient(cleaned, catalog);
  return match ? { type: 'existing', ingredientId: match.id } : { type: 'new', name: cleaned };
}

/** A typed line: amount and item are derived from the text. */
export function lineFromText(text: string, catalog: WithId<Ingredient>[]): EditorLine {
  const raw = cleanName(text);
  const parsed = parseRecipeLine(raw);
  const match = findIngredient(parsed.name, catalog);
  return {
    raw,
    ...(parsed.amount !== undefined ? { amount: parsed.amount, unit: parsed.unit ?? 'stk' } : {}),
    target: match ? { type: 'existing', ingredientId: match.id } : targetForName(parsed.ingredientName, catalog),
  };
}

export function initialLines(base: EditorBase, catalog: WithId<Ingredient>[]): EditorLine[] {
  return base.ext.ingredients.map((entry) => {
    const name = entry.suggestedName?.trim() || parseRecipeLine(entry.raw).ingredientName;
    // The catalog may have changed since the import (items created or merged).
    const match = catalog.find((i) => i.id === entry.ingredientId);
    const { raw, ingredientId, suggestedName, amount, unit, stepIndices, ...unknown } = entry;
    return {
      raw,
      ...(amount !== undefined ? { amount, unit: unit ?? 'stk' } : {}),
      ...(stepIndices ? { stepIndices } : {}),
      ...(Object.keys(unknown).length > 0 ? { unknown } : {}),
      target: match ? { type: 'existing', ingredientId: match.id } : targetForName(name, catalog),
    };
  });
}

function sameTarget(a: EditorTarget, b: EditorTarget): boolean {
  if (a.type === 'existing') return b.type === 'existing' && a.ingredientId === b.ingredientId;
  return b.type === 'new' && normalizeName(a.name) === normalizeName(b.name);
}

/**
 * The line after its text was changed in the form. Amount and item follow the new text.
 * A manual assignment is kept as long as only the amount changes ("2 garlic cloves" ->
 * "3 garlic cloves"); if the name in the line changes, the item is derived again.
 *
 * If the assigned item no longer exists (deleted or merged while the form was open), the text counts
 * as well.
 */
export function editedLine(line: EditorLine, text: string, catalog: WithId<Ingredient>[]): EditorLine {
  const raw = cleanName(text);
  const { target } = line;
  const targetGone = target.type === 'existing' && !catalog.some((i) => i.id === target.ingredientId);
  if (raw === line.raw && !targetGone) return line;

  const derived = {
    ...lineFromText(raw, catalog),
    ...(line.stepIndices ? { stepIndices: line.stepIndices } : {}),
    ...(line.unknown ? { unknown: line.unknown } : {}),
  };
  if (targetGone) return derived;
  const assignedByHand = !sameTarget(lineFromText(line.raw, catalog).target, target);
  const sameName =
    normalizeName(parseRecipeLine(raw).ingredientName) === normalizeName(parseRecipeLine(line.raw).ingredientName);
  return assignedByHand && sameName ? { ...derived, target } : derived;
}

const PLURAL_ENDINGS = ['e', 'er', 'en', 'n', 's', 'es'];

/** An added "s" only counts from three letters on: German "Ei" (egg) and "Eis" (ice cream) are different things. */
function isPlural(singular: string, plural: string): boolean {
  const ending = plural.slice(singular.length);
  return PLURAL_ENDINGS.includes(ending) && (singular.length >= 3 || !ending.endsWith('s'));
}

/** What was understood of a line, e.g. "200 g · Flour". */
export function recognizedText(line: EditorLine, itemName: string, language: Language): string {
  const amount = line.amount !== undefined ? formatAmount(line.amount, line.unit ?? 'stk', language) : undefined;
  return [amount, itemName].filter(Boolean).join(' · ');
}

/**
 * Whether `recognizedText` only repeats the line ("200 g flour" -> "200 g · Flour"). The form then keeps quiet. It
 * speaks up if the item has another name than the line or if the amount was read differently or not at all.
 */
export function isObvious(line: EditorLine, itemName: string, language: Language): boolean {
  const written = normalizeName(parseRecipeLine(line.raw).ingredientName);
  const item = normalizeName(itemName);
  const [shorter, longer] = written.length < item.length ? [written, item] : [item, written];
  if (longer !== shorter && !(longer.startsWith(shorter) && isPlural(shorter, longer))) return false;
  if (line.amount === undefined) return !/\d/.test(line.raw);
  const amount = formatAmount(line.amount, line.unit ?? 'stk', language);
  const shown = line.unit === undefined || line.unit === 'stk' ? amount.split(' ')[0] : amount;
  const compact = (text: string) => text.toLowerCase().replace(/\s/g, '');
  return compact(line.raw).startsWith(compact(shown));
}

/**
 * Items that resemble a name, the best one first. Basis for the suggestion below a "new" line
 * ("or wheat flour?"). It is only assigned if the user taps it.
 *
 * Whole words and the start or end of a word count ("flour" -> "wheat flour", "garlic cloves" ->
 * "garlic"), not arbitrary substrings: "ice" should not suggest "spices".
 */
export function similarIngredients<T extends Ingredient>(name: string, catalog: WithId<T>[]): WithId<T>[] {
  const query = normalizeName(name);
  if (query.length < 2) return [];
  const queryWords = query.split(' ');

  const rank = (candidate: string): number | undefined => {
    if (candidate === query) return 0;
    // A whole word matches: "fresh parsley" and "parsley".
    if (queryWords.includes(candidate) || candidate.split(' ').includes(query)) return 1;
    // Singular and plural where the catalog matching does not apply, e.g. for very short words.
    const [shorter, longer] = candidate.length < query.length ? [candidate, query] : [query, candidate];
    if (longer.startsWith(shorter) && isPlural(shorter, longer)) return 1;
    // The item is a kind of what was typed: "berries" and "strawberries".
    if (candidate.endsWith(query) || (query.length >= 3 && candidate.startsWith(query))) return 2;
    // What was typed builds on the item: "cornstarch" and "corn".
    if (candidate.length >= 4 && (query.startsWith(candidate) || query.endsWith(candidate))) return 3;
    return undefined;
  };

  return catalog
    .flatMap((ingredient) => {
      const ranks = [ingredient.nameNormalized, ...ingredient.aliases].map(rank).filter((r) => r !== undefined);
      return ranks.length > 0 ? [{ ingredient, rank: Math.min(...ranks) }] : [];
    })
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        Math.abs(a.ingredient.nameNormalized.length - query.length) -
          Math.abs(b.ingredient.nameNormalized.length - query.length) ||
        compareText(a.ingredient.name, b.ingredient.name),
    )
    .map(({ ingredient }) => ingredient);
}

/** Names of the items that are created on save, once per name. */
export function newIngredients(lines: EditorLine[]): string[] {
  const byName = new Map<string, string>();
  for (const { target } of lines) {
    if (target.type !== 'new') continue;
    const key = normalizeName(target.name);
    if (!byName.has(key)) byName.set(key, target.name);
  }
  return [...byName.values()];
}

/**
 * Remembering assignments: if a line is assigned to an existing item although its text alone does not
 * lead to any item ("2 garlic cloves" at "garlic"), the name in the line becomes an alias of that
 * item. The next recipe then matches automatically.
 *
 * Nothing is learned if the text already leads to an item (the assigned one or another one) or if the
 * same name would point to several items.
 */
export function aliasesToLearn(
  lines: EditorLine[],
  catalog: WithId<Ingredient>[],
): { ingredientId: string; alias: string }[] {
  // Names that become items of their own in the same save cannot be used as an alias.
  const taken = new Set(newIngredients(lines).map(normalizeName));
  const byAlias = new Map<string, Set<string>>();
  for (const { raw, target } of lines) {
    if (target.type !== 'existing' || !catalog.some((i) => i.id === target.ingredientId)) continue;
    const parsed = parseRecipeLine(raw);
    if (findIngredient(parsed.name, catalog) ?? findIngredient(parsed.ingredientName, catalog)) continue;
    const alias = normalizeName(parsed.ingredientName);
    if (!alias || taken.has(alias)) continue;
    byAlias.set(alias, (byAlias.get(alias) ?? new Set()).add(target.ingredientId));
  }
  return [...byAlias.entries()].flatMap(([alias, ingredientIds]) =>
    ingredientIds.size === 1 ? [{ ingredientId: [...ingredientIds][0], alias }] : [],
  );
}

/** Pasted text: every paragraph becomes a line of its own, both for ingredients and for steps. */
export function splitLines(text: string): string[] {
  return text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/** The fields of the form besides the ingredient lines. */
export interface EditorFields {
  name: string;
  servings: number;
  /** Total time in minutes. */
  totalMinutes?: number;
  /** Address of the recipe page or free text. */
  source: string;
  note: string;
  steps: string[];
}

export function initialFields(base: EditorBase): EditorFields {
  const totalMinutes = parseDuration(base.totalTime);
  return {
    name: base.name,
    servings: base.ext.servings,
    ...(totalMinutes ? { totalMinutes } : {}),
    source: base.isBasedOn ?? '',
    note: base.description ?? '',
    steps: base.recipeInstructions.map((step) => step.text),
  };
}

/**
 * Builds the recipe from the form. `createdIds` contains the IDs of the newly created items, the key
 * is the normalized name.
 */
export function buildRecipe(
  base: EditorBase,
  edits: EditorFields & { lines: EditorLine[] },
  createdIds: Map<string, string>,
): Omit<Recipe, 'createdAt'> {
  // References to steps are only correct as long as the steps have not changed.
  const stepsUnchanged =
    edits.steps.length === base.recipeInstructions.length &&
    edits.steps.every((text, i) => text === base.recipeInstructions[i].text);

  const ingredients = edits.lines.map((line) => {
    const ingredientId =
      line.target.type === 'existing' ? line.target.ingredientId : createdIds.get(normalizeName(line.target.name));
    if (!ingredientId) throw new Error(`Ingredient not assigned: ${line.raw}`);
    return {
      ...line.unknown,
      raw: line.raw,
      ingredientId,
      ...(line.amount !== undefined ? { amount: line.amount, unit: line.unit ?? 'stk' } : {}),
      ...(line.stepIndices && stepsUnchanged ? { stepIndices: line.stepIndices } : {}),
    };
  });

  return {
    '@context': base['@context'] ?? 'https://schema.org',
    '@type': 'Recipe',
    name: edits.name.trim(),
    ...(edits.note.trim() ? { description: edits.note.trim() } : {}),
    ...(base.image ? { image: base.image } : {}),
    ...(base.recipeYield ? { recipeYield: base.recipeYield } : {}),
    ...(edits.totalMinutes ? { totalTime: toIsoDuration(edits.totalMinutes) } : {}),
    recipeIngredient: edits.lines.map((line) => line.raw),
    recipeInstructions: edits.steps.map(
      (text) => base.recipeInstructions.find((step) => step.text === text) ?? { '@type': 'HowToStep' as const, text },
    ),
    ...(edits.source.trim() ? { isBasedOn: edits.source.trim() } : {}),
    ext: { servings: edits.servings, ingredients },
  };
}
