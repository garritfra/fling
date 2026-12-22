import type { Ingredient, Recipe, RecipeDraft, Unit, WithId } from '../../../schema';
import { findIngredient, normalizeName } from '../../lib/catalog';
import { guessCategory, isLikelyPantryStaple } from '../../lib/ingredientDefaults';
import { parseRecipeLine } from './ingredientLine';

/**
 * Zustand des Rezept-Formulars. Dasselbe Formular prüft importierte Entwürfe, legt Rezepte von
 * Hand an und bearbeitet gespeicherte.
 *
 * Eine Zutatenzeile ist Freitext wie auf der Einkaufsliste ("200 g Mehl"). Menge und Katalog-Zutat
 * werden daraus abgeleitet; nichts muss von Hand zugeordnet werden. Neue Zutaten bekommen eine
 * geratene Kategorie und entstehen erst beim Speichern im Katalog.
 */

export type EditorTarget =
  | { type: 'existing'; ingredientId: string }
  | { type: 'new'; name: string; category: string; pantryStaple: boolean };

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

/**
 * Ziel für einen Zutatennamen: Ein Katalog-Treffer gewinnt, sonst wird es eine neue Zutat.
 * Bleibt der Name einer neuen Zutat gleich, bleiben auch ihre Kategorie und ihr Vorrat-Status.
 */
export function targetForName(
  name: string,
  catalog: WithId<Ingredient>[],
  previous?: EditorTarget,
  category?: string,
): EditorTarget {
  const cleaned = cleanName(name);
  const match = findIngredient(cleaned, catalog);
  if (match) return { type: 'existing', ingredientId: match.id };
  const kept =
    previous?.type === 'new' && normalizeName(previous.name) === normalizeName(cleaned) ? previous : undefined;
  return {
    type: 'new',
    name: cleaned,
    category: category ?? kept?.category ?? guessCategory(cleaned),
    pantryStaple: kept?.pantryStaple ?? isLikelyPantryStaple(cleaned),
  };
}

/** Eine getippte Zeile: Menge und Zutat werden aus dem Text abgeleitet. */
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
    // Der Katalog kann sich seit dem Import geändert haben (Zutat angelegt oder zusammengeführt).
    const match = catalog.find((i) => i.id === entry.ingredientId);
    return {
      raw: entry.raw,
      ...(entry.amount !== undefined ? { amount: entry.amount, unit: entry.unit ?? 'stk' } : {}),
      ...(entry.stepIndices ? { stepIndices: entry.stepIndices } : {}),
      target: match ? { type: 'existing', ingredientId: match.id } : targetForName(name, catalog),
    };
  });
}

function sameNewIngredient(a: EditorTarget, b: EditorTarget): boolean {
  return a.type === 'new' && b.type === 'new' && normalizeName(a.name) === normalizeName(b.name);
}

/**
 * Ersetzt eine Zeile. Kategorie und Vorrat einer neuen Zutat gelten für alle Zeilen mit
 * demselben Namen ("300 g Mehl" für den Teig, "275 g Mehl" für die Streusel).
 */
export function updateLine(lines: EditorLine[], index: number, line: EditorLine): EditorLine[] {
  return lines.map((other, i) => {
    if (i === index) return line;
    return sameNewIngredient(other.target, line.target) ? { ...other, target: line.target } : other;
  });
}

/** Hängt eine Zeile an. Gibt es dieselbe neue Zutat schon, übernimmt die Zeile deren Einstellungen. */
export function addLine(lines: EditorLine[], line: EditorLine): EditorLine[] {
  const twin = lines.find((other) => sameNewIngredient(other.target, line.target));
  return [...lines, twin ? { ...line, target: twin.target } : line];
}

/** Neue Katalog-Zutaten, je Name einmal. */
export function newIngredients(lines: EditorLine[]): { name: string; category: string; pantryStaple: boolean }[] {
  const byName = new Map<string, { name: string; category: string; pantryStaple: boolean }>();
  for (const { target } of lines) {
    if (target.type !== 'new') continue;
    const key = normalizeName(target.name);
    if (!byName.has(key)) byName.set(key, { name: target.name, category: target.category, pantryStaple: target.pantryStaple });
  }
  return [...byName.values()];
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
 * Baut aus dem Formular das Rezept. `createdIds` enthält die IDs der neu angelegten Zutaten,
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
