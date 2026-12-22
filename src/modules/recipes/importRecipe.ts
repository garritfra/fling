import type { Ingredient, RecipeDraft, SchemaOrgRecipe, WithId } from '../../../schema';
import { findIngredient } from '../../lib/catalog';
import { parseDuration, toIsoDuration } from './duration';
import { parseRecipeLine } from './ingredientLine';

/**
 * URL-Import, komplett in der App: HTML laden, schema.org-JSON-LD auslesen, Zutatenzeilen mit dem
 * gemeinsamen Parser zerlegen, auf den Katalog abbilden. Das Ergebnis ist immer ein Entwurf.
 */

/** Fehler mit einer Meldung, die dem Nutzer angezeigt werden kann. */
export class ImportError extends Error {}

const DEFAULT_SERVINGS = 4;
const FETCH_TIMEOUT_MS = 15_000;

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toArray(value: unknown): unknown[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

// ---------------------------------------------------------------------------
// Text bereinigen
// ---------------------------------------------------------------------------

const namedEntities: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  auml: 'ä',
  ouml: 'ö',
  uuml: 'ü',
  Auml: 'Ä',
  Ouml: 'Ö',
  Uuml: 'Ü',
  szlig: 'ß',
  eacute: 'é',
  egrave: 'è',
  agrave: 'à',
  ccedil: 'ç',
  deg: '°',
  frac12: '½',
  frac14: '¼',
  frac34: '¾',
  ndash: '–',
  mdash: '—',
  hellip: '…',
};

function decodeEntity(match: string, body: string): string {
  if (body[0] === '#') {
    const hex = body[1] === 'x' || body[1] === 'X';
    const code = parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
  }
  return namedEntities[body] ?? match;
}

/** Entfernt HTML-Tags und -Entities. Absätze und Zeilenumbrüche bleiben als `\n` erhalten. */
export function cleanText(input: string): string {
  return input
    .replace(/<br\s*\/?>|<\/p>|<\/li>|<\/div>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#[xX]?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g, decodeEntity)
    .replace(/\r/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

function singleLine(input: string): string {
  return cleanText(input).replace(/\n/g, ' ');
}

function firstText(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value;
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// JSON-LD finden
// ---------------------------------------------------------------------------

const LD_SCRIPT = /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;

function parseJson(text: string): unknown {
  const body = text
    .trim()
    .replace(/^<!--/, '')
    .replace(/-->$/, '')
    .replace(/^\/\/\s*<!\[CDATA\[/, '')
    .replace(/\/\/\s*\]\]>$/, '')
    .trim();
  try {
    return JSON.parse(body);
  } catch {
    // Manche Seiten schreiben rohe Zeilenumbrüche in Strings.
    try {
      return JSON.parse(body.replace(/\p{Cc}+/gu, ' '));
    } catch {
      return undefined;
    }
  }
}

function isRecipe(node: JsonObject): boolean {
  return toArray(node['@type']).some((t) => t === 'Recipe' || t === 'https://schema.org/Recipe');
}

function findRecipe(node: unknown, depth = 0): JsonObject | undefined {
  if (depth > 4) return undefined;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findRecipe(child, depth + 1);
      if (found) return found;
    }
    return undefined;
  }
  if (!isObject(node)) return undefined;
  if (isRecipe(node)) return node;
  return findRecipe(node['@graph'], depth + 1) ?? findRecipe(node.mainEntity, depth + 1);
}

/** Sammelt alle Knoten mit `@id`, damit Verweise aufgelöst werden können. */
function collectIds(node: unknown, index: Map<string, JsonObject>, depth = 0): void {
  if (depth > 4) return;
  if (Array.isArray(node)) {
    node.forEach((child) => collectIds(child, index, depth + 1));
    return;
  }
  if (!isObject(node)) return;
  const id = node['@id'];
  if (typeof id === 'string' && Object.keys(node).length > 1) index.set(id, node);
  collectIds(node['@graph'], index, depth + 1);
}

/** `{ "@id": … }` -> der Knoten, auf den verwiesen wird (z. B. das Bild bei Chefkoch). */
function resolveRefs(value: unknown, index: Map<string, JsonObject>): unknown {
  if (Array.isArray(value)) return value.map((child) => resolveRefs(child, index));
  if (isObject(value) && typeof value['@id'] === 'string' && Object.keys(value).length === 1) {
    return index.get(value['@id']) ?? value;
  }
  return value;
}

/** Liefert das erste schema.org/Recipe aus den JSON-LD-Blöcken einer Seite (roh, nicht normalisiert). */
export function extractJsonLdRecipe(html: string): JsonObject | undefined {
  for (const match of html.matchAll(LD_SCRIPT)) {
    const document = parseJson(match[1]);
    const found = findRecipe(document);
    if (!found) continue;
    const index = new Map<string, JsonObject>();
    collectIds(document, index);
    return { ...found, image: resolveRefs(found.image, index), author: resolveRefs(found.author, index) };
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Normalisieren: die vielen erlaubten Formen von schema.org auf das gespeicherte Format bringen
// ---------------------------------------------------------------------------

function instructionSteps(node: unknown): string[] {
  if (typeof node === 'string') {
    return cleanText(node)
      .split('\n')
      .map((line) => line.replace(/^\d+[.)]\s+/, '').trim())
      .filter(Boolean);
  }
  if (Array.isArray(node)) return node.flatMap(instructionSteps);
  if (isObject(node)) {
    // HowToSection, ItemList
    if (node.itemListElement !== undefined) return instructionSteps(node.itemListElement);
    const text = firstText(node.text, node.description, node.name);
    const step = text ? singleLine(text) : '';
    return step ? [step] : [];
  }
  return [];
}

function absoluteUrl(src: string, pageUrl: string | undefined): string | undefined {
  const value = src.trim();
  if (/^https:\/\//i.test(value)) return value;
  // Android lädt kein Klartext-HTTP.
  if (/^http:\/\//i.test(value)) return value.replace(/^http:/i, 'https:');
  if (value.startsWith('//')) return `https:${value}`;
  const origin = pageUrl?.match(/^https?:\/\/[^/?#]+/i)?.[0];
  if (value.startsWith('/') && origin) return origin + value;
  return undefined;
}

function imageUrl(node: unknown, pageUrl: string | undefined): string | undefined {
  if (typeof node === 'string') return absoluteUrl(node, pageUrl);
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = imageUrl(child, pageUrl);
      if (found) return found;
    }
    return undefined;
  }
  if (isObject(node)) return imageUrl(node.url ?? node.contentUrl, pageUrl);
  return undefined;
}

function yieldText(node: unknown): string | undefined {
  const values = toArray(node)
    .filter((v): v is string | number => typeof v === 'string' || typeof v === 'number')
    .map((v) => singleLine(String(v)))
    .filter(Boolean);
  // ["4", "4 Portionen"] -> die sprechendere Angabe
  return values.find((v) => /\p{L}/u.test(v)) ?? values[0];
}

/** Basis-Portionen aus recipeYield ("4 Portionen", "4-6", "Ergibt 12 Stück"). */
export function parseServings(recipeYield: string | undefined): number | undefined {
  const match = recipeYield?.match(/\d+(?:[.,]\d+)?/);
  if (!match) return undefined;
  const value = Number(match[0].replace(',', '.'));
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

/** "Apfelkuchen von heresbach" -> "Apfelkuchen" (Chefkoch hängt den Autor an den Namen). */
function withoutAuthor(name: string, author: unknown): string {
  for (const entry of toArray(author)) {
    const authorName = typeof entry === 'string' ? entry : isObject(entry) ? entry.name : undefined;
    if (typeof authorName !== 'string' || !authorName.trim()) continue;
    const suffix = ` von ${authorName.trim()}`;
    if (name.length > suffix.length && name.endsWith(suffix)) return name.slice(0, -suffix.length).trim();
  }
  return name;
}

/** Gesamtzeit in Minuten. Fehlt `totalTime`, zählen Arbeits- und Kochzeit zusammen. */
function totalMinutes(raw: JsonObject): number | undefined {
  const duration = (node: unknown) => (typeof node === 'string' ? parseDuration(node) : undefined);
  const parts = (duration(raw.prepTime) ?? 0) + (duration(raw.cookTime) ?? 0);
  return duration(raw.totalTime) ?? (parts > 0 ? parts : undefined);
}

/** Bringt ein rohes schema.org/Recipe auf die gespeicherten Felder. */
export function normalizeRecipe(raw: JsonObject, pageUrl?: string): SchemaOrgRecipe {
  const recipeIngredient = toArray(raw.recipeIngredient ?? raw.ingredients)
    .filter((line): line is string => typeof line === 'string')
    .map(singleLine)
    .filter(Boolean);
  const steps = instructionSteps(raw.recipeInstructions);
  if (recipeIngredient.length === 0 && steps.length === 0) {
    throw new ImportError('Das Rezept auf dieser Seite enthält weder Zutaten noch Schritte.');
  }

  const name = firstText(raw.name, raw.headline);
  const description = firstText(raw.description);
  const image = imageUrl(raw.image, pageUrl);
  const recipeYield = yieldText(raw.recipeYield);
  const minutes = totalMinutes(raw);

  return {
    '@context': 'https://schema.org',
    '@type': 'Recipe',
    name: name ? withoutAuthor(singleLine(name), raw.author) : 'Rezept ohne Namen',
    ...(description ? { description: cleanText(description) } : {}),
    ...(image ? { image } : {}),
    ...(recipeYield ? { recipeYield } : {}),
    ...(minutes ? { totalTime: toIsoDuration(minutes) } : {}),
    recipeIngredient,
    recipeInstructions: steps.map((text) => ({ '@type': 'HowToStep', text })),
    ...(pageUrl ? { isBasedOn: pageUrl } : {}),
  };
}

export function recipeFromHtml(html: string, pageUrl?: string): SchemaOrgRecipe {
  const raw = extractJsonLdRecipe(html);
  if (!raw) throw new ImportError('Auf dieser Seite wurde kein Rezept (schema.org) gefunden.');
  return normalizeRecipe(raw, pageUrl);
}

// ---------------------------------------------------------------------------
// Erweiterung `ext`: Zutatenzeilen zerlegen und auf den Katalog abbilden
// ---------------------------------------------------------------------------

export function buildDraftRecipe(recipe: SchemaOrgRecipe, catalog: WithId<Ingredient>[]): RecipeDraft['recipe'] {
  return {
    ...recipe,
    ext: {
      servings: parseServings(recipe.recipeYield) ?? DEFAULT_SERVINGS,
      ingredients: recipe.recipeIngredient.map((raw) => {
        const parsed = parseRecipeLine(raw);
        const match = findIngredient(parsed.name, catalog) ?? findIngredient(parsed.ingredientName, catalog);
        return {
          raw,
          ingredientId: match?.id ?? null,
          ...(match ? {} : { suggestedName: parsed.ingredientName }),
          ...(parsed.amount !== undefined ? { amount: parsed.amount, unit: parsed.unit } : {}),
        };
      }),
    },
  };
}

// ---------------------------------------------------------------------------
// Laden
// ---------------------------------------------------------------------------

export function normalizeUrl(input: string): string | undefined {
  const trimmed = input.trim();
  if (!trimmed || /\s/.test(trimmed)) return undefined;
  // Android lädt kein Klartext-HTTP.
  const url = /^https?:\/\//i.test(trimmed) ? trimmed.replace(/^http:/i, 'https:') : `https://${trimmed}`;
  return /^https?:\/\/[^/?#]+\.[^/?#]+/i.test(url) ? url : undefined;
}

/** Für die Anzeige der Quelle: "https://www.chefkoch.de/rezepte/…" -> "chefkoch.de". Freier Text hat keinen Host. */
export function sourceHost(url: string | undefined): string | undefined {
  return url?.match(/^https?:\/\/(?:www\.)?([^/?#]+)/i)?.[1];
}

export async function fetchRecipe(url: string): Promise<SchemaOrgRecipe> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  let html: string;
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'text/html,application/xhtml+xml' },
    });
    if (!response.ok) throw new ImportError(`Die Seite konnte nicht geladen werden (HTTP ${response.status}).`);
    html = await response.text();
  } catch (error) {
    if (error instanceof ImportError) throw error;
    throw new ImportError('Die Seite konnte nicht geladen werden. Besteht eine Internetverbindung?');
  } finally {
    clearTimeout(timeout);
  }
  return recipeFromHtml(html, url);
}
