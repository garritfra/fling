import type { Ingredient, Recipe, RecipeDraft, Unit, WithId } from '../../../schema';
import { findIngredient, normalizeName } from '../../lib/catalog';
import { parseDuration, toIsoDuration } from './duration';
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

/** Eine frisch eingefügte, noch leere Zeile. */
export const emptyLine: EditorLine = { raw: '', target: { type: 'new', name: '' } };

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

function sameTarget(a: EditorTarget, b: EditorTarget): boolean {
  if (a.type === 'existing') return b.type === 'existing' && a.ingredientId === b.ingredientId;
  return b.type === 'new' && normalizeName(a.name) === normalizeName(b.name);
}

/**
 * Die Zeile, nachdem ihr Text im Formular geändert wurde. Menge und Artikel folgen dem neuen Text.
 * Eine Zuordnung von Hand bleibt, solange sich nur die Menge ändert ("2 Knoblauchzehen" ->
 * "3 Knoblauchzehen"); ändert sich der Name in der Zeile, wird neu abgeleitet.
 *
 * Gibt es den zugeordneten Artikel nicht mehr (gelöscht oder zusammengeführt, während das Formular
 * offen war), zählt ebenfalls der Text.
 */
export function editedLine(line: EditorLine, text: string, catalog: WithId<Ingredient>[]): EditorLine {
  const raw = cleanName(text);
  const { target } = line;
  const targetGone = target.type === 'existing' && !catalog.some((i) => i.id === target.ingredientId);
  if (raw === line.raw && !targetGone) return line;

  const derived = {
    ...lineFromText(raw, catalog),
    ...(line.stepIndices ? { stepIndices: line.stepIndices } : {}),
  };
  if (targetGone) return derived;
  const assignedByHand = !sameTarget(lineFromText(line.raw, catalog).target, target);
  const sameName =
    normalizeName(parseRecipeLine(raw).ingredientName) === normalizeName(parseRecipeLine(line.raw).ingredientName);
  return assignedByHand && sameName ? { ...derived, target } : derived;
}

const PLURAL_ENDINGS = ['e', 'er', 'en', 'n'];

/**
 * Artikel, die einem Namen ähneln, der beste zuerst. Grundlage für den Vorschlag unter einer
 * „neuen“ Zeile („oder Weizenmehl?“) – zugeordnet wird nur, wenn der Nutzer ihn antippt.
 *
 * Es zählen ganze Wörter und Wortanfang oder -ende ("Mehl" -> "Weizenmehl", "Knoblauchzehen" ->
 * "Knoblauch"), nicht beliebige Teilstrings: "Ei" soll nicht "Reis" vorschlagen.
 */
export function similarIngredients<T extends Ingredient>(name: string, catalog: WithId<T>[]): WithId<T>[] {
  const query = normalizeName(name);
  if (query.length < 2) return [];
  const queryWords = query.split(' ');

  const rank = (candidate: string): number | undefined => {
    if (candidate === query) return 0;
    // Ein ganzes Wort stimmt überein: "frische Petersilie" und "Petersilie".
    if (queryWords.includes(candidate) || candidate.split(' ').includes(query)) return 1;
    // Einzahl und Mehrzahl, wo der Abgleich des Katalogs nicht greift: "Ei" und "Eier".
    const [shorter, longer] = candidate.length < query.length ? [candidate, query] : [query, candidate];
    if (longer.startsWith(shorter) && PLURAL_ENDINGS.includes(longer.slice(shorter.length))) return 1;
    // Der Artikel ist eine Sorte des Getippten: "Mehl" und "Weizenmehl".
    if (candidate.endsWith(query) || (query.length >= 3 && candidate.startsWith(query))) return 2;
    // Das Getippte baut auf dem Artikel auf: "Knoblauchzehen" und "Knoblauch".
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
        a.ingredient.name.localeCompare(b.ingredient.name, 'de'),
    )
    .map(({ ingredient }) => ingredient);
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

/** Die Felder des Formulars neben den Zutatenzeilen. */
export interface EditorFields {
  name: string;
  servings: number;
  /** Gesamtzeit in Minuten. */
  totalMinutes?: number;
  /** Adresse der Rezeptseite oder freier Text. */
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
 * Baut aus dem Formular das Rezept. `createdIds` enthält die IDs der neu angelegten Artikel,
 * Schlüssel ist der normalisierte Name.
 */
export function buildRecipe(
  base: EditorBase,
  edits: EditorFields & { lines: EditorLine[] },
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
    ...(edits.note.trim() ? { description: edits.note.trim() } : {}),
    ...(base.image ? { image: base.image } : {}),
    ...(base.recipeYield ? { recipeYield: base.recipeYield } : {}),
    ...(edits.totalMinutes ? { totalTime: toIsoDuration(edits.totalMinutes) } : {}),
    recipeIngredient: edits.lines.map((line) => line.raw),
    recipeInstructions: edits.steps.map((text) => ({ '@type': 'HowToStep' as const, text })),
    ...(edits.source.trim() ? { isBasedOn: edits.source.trim() } : {}),
    ext: { servings: edits.servings, ingredients },
  };
}
