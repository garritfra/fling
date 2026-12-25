import { gunzipSync, strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { Ingredient, Recipe, SchemaOrgRecipe, WithId } from '../../../schema';
import { newIngredient, normalizeName } from '../../lib/catalog';
import { toIsoDuration } from './duration';
import { buildRecipe, initialFields, initialLines, newIngredients } from './editor';
import { buildDraftRecipe, extractJsonLdRecipe, normalizeRecipe } from './importRecipe';
import { parseRecipeMd, toRecipeMd, type ImportedRecipe, type LeftOut, type RecipeMdLabels } from './recipeMd';

/** Import and export of recipes as text and files. Everything ends up as a schema.org/Recipe, like the import from a link. */

export interface ImportResult {
  /** Whether it was a file or pasted text. */
  fromFile: boolean;
  /** Not known for every file. */
  fileName?: string;
  recipes: ImportedRecipe[];
  /** Names of files that look like a recipe but could not be read. */
  unreadable: string[];
}

type JsonObject = Record<string, unknown>;
const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);

function sectionNames(instructions: unknown): string[] {
  if (Array.isArray(instructions)) return instructions.flatMap(sectionNames);
  if (!isObject(instructions) || instructions['@type'] !== 'HowToSection') return [];
  return [text(instructions.name)].filter((name) => name !== undefined);
}

function fromSchemaOrg(raw: JsonObject): ImportedRecipe {
  const source = text(raw.isBasedOn) ?? text(raw.url) ?? text(raw.orgURL);
  const keywords = Array.isArray(raw.keywords) ? raw.keywords.map(String) : (text(raw.keywords)?.split(',') ?? []);
  const leftOut: LeftOut = {
    tags: keywords.map((keyword) => keyword.trim()).filter(Boolean),
    headings: sectionNames(raw.recipeInstructions),
  };
  return { recipe: { ...normalizeRecipe(raw), ...(source ? { isBasedOn: source } : {}) }, leftOut };
}

/** "1 hr 15 min" as Paprika writes it. */
function minutesFrom(value: string | undefined): number {
  const hours = Number(value?.match(/(\d+)\s*h/i)?.[1] ?? 0);
  return hours * 60 + Number(value?.match(/(\d+)\s*m/i)?.[1] ?? 0);
}

function fromPaprika(raw: JsonObject): ImportedRecipe {
  const minutes = minutesFrom(text(raw.total_time)) || minutesFrom(text(raw.prep_time)) + minutesFrom(text(raw.cook_time));
  return fromSchemaOrg({
    '@type': 'Recipe',
    name: raw.name,
    description: [text(raw.description), text(raw.notes)].filter(Boolean).join('\n'),
    image: raw.image_url,
    recipeYield: raw.servings,
    ...(minutes ? { totalTime: toIsoDuration(minutes) } : {}),
    recipeIngredient: text(raw.ingredients)?.split('\n'),
    recipeInstructions: raw.directions,
    keywords: raw.categories,
    isBasedOn: text(raw.source_url) ?? text(raw.source),
  });
}

function fromJson(json: unknown): ImportedRecipe[] {
  if (Array.isArray(json)) return json.flatMap(fromJson);
  if (!isObject(json)) return [];
  if (json['@graph']) return fromJson(json['@graph']);
  const type = json['@type'];
  return type === 'Recipe' || (Array.isArray(type) && type.includes('Recipe')) ? [fromSchemaOrg(json)] : [];
}

/** Recipes in a text: RecipeMD, schema.org JSON or the HTML of a recipe page. Empty if it is none of them. */
export function recipesFromText(input: string): ImportedRecipe[] {
  const trimmed = input.trim();
  if (/^[{[]/.test(trimmed)) {
    try {
      return fromJson(JSON.parse(trimmed));
    } catch {
      return [];
    }
  }
  if (trimmed.startsWith('<')) {
    const raw = extractJsonLdRecipe(trimmed);
    return raw ? [fromSchemaOrg(raw)] : [];
  }
  const recipe = parseRecipeMd(trimmed);
  return recipe && recipe.recipe.recipeIngredient.length + recipe.recipe.recipeInstructions.length > 0 ? [recipe] : [];
}

/** What to import from a text another app shared. A message with a link in it is about the page behind the link. */
export function importableText(input: string): string {
  if (recipesFromText(input).length > 0) return input;
  return input.match(/https?:\/\/[^\s<>"]+/i)?.[0] ?? input;
}

const RECIPE_FILE = /\.(?:json|md|markdown|html?|paprikarecipe)$/i;

function readFile(bytes: Uint8Array): ImportedRecipe[] {
  // Only Paprika compresses single recipes.
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) return [fromPaprika(JSON.parse(strFromU8(gunzipSync(bytes))))];
  return recipesFromText(strFromU8(bytes));
}

/** Reads a single recipe file or an archive with many (Nextcloud Cookbook, Paprika, Fling's own export). */
export function recipesFromFile(fileName: string | undefined, bytes: Uint8Array): ImportResult {
  const result: ImportResult = { fromFile: true, ...(fileName ? { fileName } : {}), recipes: [], unreadable: [] };
  let files: Record<string, Uint8Array> = { [fileName ?? '']: bytes };
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    try {
      files = unzipSync(bytes, { filter: ({ name }) => RECIPE_FILE.test(name) });
    } catch {
      // The archive is damaged.
      return result;
    }
  }
  for (const [path, content] of Object.entries(files)) {
    const parts = path.split('/');
    const base = parts[parts.length - 1];
    if (base.startsWith('.') || parts[0] === '__MACOSX') continue;
    try {
      const found = readFile(content);
      if (found.length > 0) result.recipes.push(...found);
      else result.unreadable.push(path);
    } catch {
      result.unreadable.push(path);
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Several recipes at once
// ---------------------------------------------------------------------------

/** Whether the household already has this recipe: same source link or same name. */
export function isKnown(recipe: SchemaOrgRecipe, existing: SchemaOrgRecipe[]): boolean {
  return existing.some(
    (other) =>
      normalizeName(other.name) === normalizeName(recipe.name) ||
      (/^https?:/.test(recipe.isBasedOn ?? '') && other.isBasedOn === recipe.isBasedOn),
  );
}

export interface ImportPlan {
  recipes: Omit<Recipe, 'createdAt'>[];
  /** Items that do not exist yet, with the ids the recipes refer to. */
  items: WithId<Ingredient>[];
}

/** The part of the plan for the chosen recipes, with only the items these need. */
export function planFor(plan: ImportPlan, chosen: (index: number) => boolean): ImportPlan {
  const recipes = plan.recipes.filter((_, index) => chosen(index));
  const used = new Set(recipes.flatMap((recipe) => recipe.ext.ingredients.map((entry) => entry.ingredientId)));
  return { recipes, items: plan.items.filter((item) => used.has(item.id)) };
}

/** Assigns all ingredients without asking. An item that is created for one recipe is found by the next ones. */
export function planImport(recipes: SchemaOrgRecipe[], catalog: WithId<Ingredient>[], newId: () => string): ImportPlan {
  const items: WithId<Ingredient>[] = [];
  const planned = recipes.map((recipe) => {
    const createdIds = new Map<string, string>();
    const base = buildDraftRecipe(recipe, [...catalog, ...items]);
    const lines = initialLines(base, [...catalog, ...items]);
    for (const name of newIngredients(lines)) {
      const item = { id: newId(), ...newIngredient(name) };
      items.push(item);
      createdIds.set(normalizeName(name), item.id);
    }
    return buildRecipe(base, { ...initialFields(base), lines }, createdIds);
  });
  return { recipes: planned, items };
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

/** The stored recipe without what only means something inside this household. */
export function toSchemaOrg(recipe: Recipe): SchemaOrgRecipe & { url?: string } {
  const { ext, createdAt, share, fromLink, ...rest } = recipe as WithId<Recipe>;
  const { id, ...schemaOrg } = rest;
  return {
    ...schemaOrg,
    recipeYield: String(ext.servings),
    // Other apps look for the source here.
    ...(/^https?:/.test(recipe.isBasedOn ?? '') ? { url: recipe.isBasedOn } : {}),
  };
}

export function toJson(recipe: Recipe): string {
  return JSON.stringify(toSchemaOrg(recipe), null, 2);
}

export function safeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'recipe';
}

function uniqueNames(recipes: Recipe[]): string[] {
  const used = new Map<string, number>();
  return recipes.map((recipe) => {
    const name = safeFileName(recipe.name);
    const count = (used.get(name.toLowerCase()) ?? 0) + 1;
    used.set(name.toLowerCase(), count);
    return count > 1 ? `${name} (${count})` : name;
  });
}

/** One folder per recipe, laid out like the folder of Nextcloud Cookbook, which other apps can import as well. */
export function toZip(recipes: Recipe[]): Uint8Array {
  const names = uniqueNames(recipes);
  return zipSync(Object.fromEntries(recipes.map((r, i) => [`Recipes/${names[i]}/recipe.json`, strToU8(toJson(r))])));
}

export function toMarkdownZip(recipes: Recipe[], labels: (recipe: Recipe) => RecipeMdLabels): Uint8Array {
  const names = uniqueNames(recipes);
  return zipSync(Object.fromEntries(recipes.map((r, i) => [`${names[i]}.md`, strToU8(toRecipeMd(r, labels(r)))])));
}
