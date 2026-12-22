import type { Ingredient, Recipe, RecipeDraft, Unit, WithId } from '../../../schema';
import { findIngredient, normalizeName } from '../../lib/catalog';
import { parseRecipeLine } from './ingredientLine';

/**
 * Zustand des Rezept-Formulars. Dasselbe Formular prüft importierte Entwürfe, legt Rezepte von
 * Hand an und bearbeitet gespeicherte.
 *
 * Eine Zutatenzeile ist Freitext wie auf der Einkaufsliste ("200 g Mehl"). Menge und Artikel
 * werden daraus abgeleitet; nichts muss von Hand zugeordnet werden. Neue Artikel entstehen erst
 * beim Speichern im Katalog – ohne Label und ohne Vorrat, die App rät nichts.
 */

export type EditorTarget = { type: 'existing'; ingredientId: string } | { type: 'new'; name: string };

export interface EditorLine {
  raw: string;
  /** Pro Basis-Portionen, in Basiseinheit. */
  amount?: number;
  unit?: Unit;
  stepIndices?: number[];
  target: EditorTarget;
}

/** Felder, aus denen das Formular startet – ein Entwurf, ein gespeichertes Rezept oder ein leeres. */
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

/** Ziel für einen Artikelnamen: Ein Katalog-Treffer gewinnt, sonst wird es ein neuer Artikel. */
export function targetForName(name: string, catalog: WithId<Ingredient>[]): EditorTarget {
  const cleaned = cleanName(name);
  const match = findIngredient(cleaned, catalog);
  return match ? { type: 'existing', ingredientId: match.id } : { type: 'new', name: cleaned };
}

/** Eine getippte Zeile: Menge und Artikel werden aus dem Text abgeleitet. */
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
    // Der Katalog kann sich seit dem Import geändert haben (Artikel angelegt oder zusammengeführt).
    const match = catalog.find((i) => i.id === entry.ingredientId);
    return {
      raw: entry.raw,
      ...(entry.amount !== undefined ? { amount: entry.amount, unit: entry.unit ?? 'stk' } : {}),
      ...(entry.stepIndices ? { stepIndices: entry.stepIndices } : {}),
      target: match ? { type: 'existing', ingredientId: match.id } : targetForName(name, catalog),
    };
  });
}

/** Namen der Artikel, die beim Speichern neu angelegt werden, je Name einmal. */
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
 * Zuordnungen merken: Steht eine Zeile bei einem vorhandenen Artikel, obwohl ihr Text von sich
 * aus zu keinem Artikel führt ("2 Knoblauchzehen" bei "Knoblauch"), wird der Name aus der Zeile
 * ein Alias dieses Artikels – das nächste Rezept trifft dann automatisch.
 *
 * Nichts gelernt wird, wenn der Text schon zu einem Artikel führt (dem zugeordneten oder einem
 * anderen) oder wenn derselbe Name auf mehrere Artikel zeigen würde.
 */
export function aliasesToLearn(
  lines: EditorLine[],
  catalog: WithId<Ingredient>[],
): { ingredientId: string; alias: string }[] {
  // Namen, die beim selben Speichern eigene Artikel werden, sind als Alias vergeben.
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

/** Ein Schritt pro Absatz. */
export function stepsFromText(text: string): string[] {
  return text
    .split(/\n+/)
    .map((step) => step.trim())
    .filter(Boolean);
}

export function stepsToText(steps: { text: string }[]): string {
  return steps.map((step) => step.text).join('\n\n');
}

/**
 * Baut aus dem Formular das Rezept. `createdIds` enthält die IDs der neu angelegten Artikel,
 * Schlüssel ist der normalisierte Name.
 */
export function buildRecipe(
  base: EditorBase,
  edits: { name: string; servings: number; lines: EditorLine[]; steps: string[] },
  createdIds: Map<string, string>,
): Omit<Recipe, 'createdAt'> {
  // Verweise auf Schritte stimmen nur, solange sich die Schritte nicht geändert haben.
  const stepsUnchanged =
    edits.steps.length === base.recipeInstructions.length &&
    edits.steps.every((text, i) => text === base.recipeInstructions[i].text);

  const ingredients = edits.lines.map((line) => {
    const ingredientId =
      line.target.type === 'existing' ? line.target.ingredientId : createdIds.get(normalizeName(line.target.name));
    if (!ingredientId) throw new Error(`Zutat nicht zugeordnet: ${line.raw}`);
    return {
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
    ...(base.description ? { description: base.description } : {}),
    ...(base.image ? { image: base.image } : {}),
    ...(base.recipeYield ? { recipeYield: base.recipeYield } : {}),
    recipeIngredient: edits.lines.map((line) => line.raw),
    recipeInstructions: edits.steps.map((text) => ({ '@type': 'HowToStep' as const, text })),
    ...(base.isBasedOn ? { isBasedOn: base.isBasedOn } : {}),
    ext: { servings: edits.servings, ingredients },
  };
}
