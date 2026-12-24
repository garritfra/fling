import type { Recipe, SchemaOrgRecipe } from '../../../schema';
import { parseIngredientLine } from '../../lib/parseIngredientLine';
import { parseDuration, toIsoDuration } from './duration';

/**
 * RecipeMD (https://recipemd.org/specification.html): a recipe as readable Markdown.
 *
 * It has no field for the total time and the source. Fling writes them as lines of the description and
 * reads them back from there.
 */

/** What a file contains but Fling has no field for. Shown in the review, so that nothing goes missing silently. */
export interface LeftOut {
  tags: string[];
  /** Headings of ingredient groups and of sections of the preparation. */
  headings: string[];
}

export interface ImportedRecipe {
  recipe: SchemaOrgRecipe;
  leftOut: LeftOut;
}

const RULE = /^ {0,3}(?:(?:- *){3,}|(?:\* *){3,}|(?:_ *){3,})$/;
const HEADING = /^#{1,6}\s+(.+?)\s*#*$/;
const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/;
const TIME = /^(?:time|zeit):\s*(\d+)\s*min\.?$/i;
const SOURCE = /^(?:source|quelle):\s*(.+)$/i;

export function isRecipeMd(text: string): boolean {
  const lines = text.trim().split(/\r?\n/);
  return /^#\s+\S/.test(lines[0]) && lines.some((line) => RULE.test(line));
}

function plain(text: string): string {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(?<![\p{L}\d])([*_])(\S(?:.*?\S)?)\1(?![\p{L}\d])/gu, '$2')
    .replace(/\\([\\`*_{}[\]()#+\-.!])/g, '$1')
    .trim();
}

function paragraphs(lines: string[]): string[] {
  return lines
    .join('\n')
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}

/** "vegan, 1,5 l" -> "vegan", "1,5 l": a comma between digits does not separate. */
function splitList(text: string): string[] {
  return text
    .split(/(?<!\d),|,(?!\d)/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/** Returns `undefined` if the text is not RecipeMD. */
export function parseRecipeMd(text: string): ImportedRecipe | undefined {
  if (!isRecipeMd(text)) return undefined;
  const [first, ...lines] = text.trim().split(/\r?\n/);
  const leftOut: LeftOut = { tags: [], headings: [] };

  const parts: string[][] = [[]];
  for (const line of lines) {
    // Only the first two lines separate, later ones belong to the preparation.
    if (parts.length < 3 && RULE.test(line)) parts.push([]);
    else parts[parts.length - 1].push(line);
  }
  const [header, ingredientLines = [], instructionLines = []] = parts;

  let recipeYield: string | undefined;
  let minutes: number | undefined;
  let source: string | undefined;
  const description: string[] = [];
  for (const paragraph of paragraphs(header)) {
    const bold = paragraph.match(/^\*\*([^*]+)\*\*$/) ?? paragraph.match(/^__([^_]+)__$/);
    const italic = paragraph.match(/^\*([^*]+)\*$/) ?? paragraph.match(/^_([^_]+)_$/);
    if (bold) recipeYield = bold[1].trim();
    else if (italic) leftOut.tags.push(...splitList(italic[1]));
    else {
      const rest = paragraph.split('\n').filter((line) => {
        const time = line.trim().match(TIME);
        const from = line.trim().match(SOURCE);
        if (time) minutes = Number(time[1]);
        if (from) source = plain(from[1]).replace(/^<(.+)>$/, '$1');
        return !time && !from;
      });
      if (rest.length > 0) description.push(plain(rest.join('\n')));
    }
  }

  const recipeIngredient: string[] = [];
  for (const line of ingredientLines) {
    const heading = line.match(HEADING);
    const item = line.match(LIST_ITEM);
    if (heading) leftOut.headings.push(plain(heading[1]));
    else if (item) recipeIngredient.push(plain(item[1]).replace(/^\.(?=\d)/, '0.'));
    else if (line.trim() && recipeIngredient.length > 0) recipeIngredient[recipeIngredient.length - 1] += ` ${plain(line)}`;
  }

  const steps: string[] = [];
  for (const paragraph of paragraphs(instructionLines)) {
    let open = false;
    for (const line of paragraph.split('\n')) {
      const heading = line.match(HEADING);
      const item = line.match(LIST_ITEM);
      if (heading) leftOut.headings.push(plain(heading[1]));
      else if (item || !open) steps.push(plain(item ? item[1] : line));
      else steps[steps.length - 1] += ` ${plain(line)}`;
      open = !heading;
    }
  }

  return {
    recipe: {
      '@context': 'https://schema.org',
      '@type': 'Recipe',
      name: plain(first.replace(/^#\s+/, '')),
      ...(description.length > 0 ? { description: description.join('\n') } : {}),
      ...(recipeYield ? { recipeYield } : {}),
      ...(minutes ? { totalTime: toIsoDuration(minutes) } : {}),
      recipeIngredient: recipeIngredient.filter(Boolean),
      recipeInstructions: steps.filter(Boolean).map((step) => ({ '@type': 'HowToStep', text: step })),
      ...(source ? { isBasedOn: source } : {}),
    },
    leftOut,
  };
}

/** "200 g flour" -> "*200 g* flour". The amount is copied as written, not converted. */
function ingredientItem(raw: string): string {
  const { amount, name } = parseIngredientLine(raw);
  const start = amount === undefined ? -1 : raw.indexOf(name);
  return start > 0 ? `- *${raw.slice(0, start).trim()}* ${raw.slice(start)}` : `- ${raw}`;
}

export interface RecipeMdLabels {
  servings: string;
  time: string;
  source: string;
}

export function toRecipeMd(recipe: Recipe, labels: RecipeMdLabels): string {
  const minutes = parseDuration(recipe.totalTime);
  const facts = [
    minutes && `${labels.time}: ${minutes} min`,
    recipe.isBasedOn && `${labels.source}: ${recipe.isBasedOn}`,
  ].filter(Boolean);
  const steps = recipe.recipeInstructions.map((step, index) => `${index + 1}. ${step.text}`);
  return [
    `# ${recipe.name}`,
    recipe.description,
    facts.join('\n'),
    `**${labels.servings}**`,
    '---',
    recipe.recipeIngredient.map(ingredientItem).join('\n'),
    ...(steps.length > 0 ? ['---', steps.join('\n')] : []),
  ]
    .filter(Boolean)
    .join('\n\n')
    .concat('\n');
}

