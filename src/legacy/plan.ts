import type { Ingredient, Label, List, Recipe, ShoppingItem, TimestampLike, WithId } from '../../schema';
import { findIngredient, newIngredient, normalizeName } from '../lib/catalog';
import { ALL_LIST_NAME } from '../lib/lists';
import { parseIngredientLine } from '../lib/parseIngredientLine';
import { buildRecipe, emptyRecipe, lineFromText, newIngredients } from '../modules/recipes/editor';
import type { LegacyHousehold } from './data';

/**
 * Was aus alten Listen und Vorlagen im neuen Haushalt wird:
 *
 *   Liste            -> Label und Liste mit ihrem Namen
 *   offener Eintrag  -> Artikel mit diesem Label, dazu ein Eintrag auf der Einkaufsliste
 *   erledigter       -> nur der Artikel
 *   Tag              -> weiteres Label
 *   Vorlage          -> Rezept ohne Zubereitung
 *
 * Vorhandene Labels, Listen und Artikel werden am Namen erkannt und weiterverwendet. Neue Dokumente
 * bekommen IDs, die nur vom Inhalt abhängen: Bricht die Übernahme ab, schreibt der nächste Versuch
 * dieselben Dokumente statt Dubletten.
 */
export interface ImportPlan {
  labels: WithId<Label>[];
  lists: WithId<List>[];
  /** Vorhandene Listen, die Labels dazubekommen. */
  listLabels: { listId: string; labelIds: string[] }[];
  ingredients: WithId<Ingredient>[];
  /** Vorhandene Artikel, die Labels dazubekommen. */
  ingredientLabels: { ingredientId: string; labelIds: string[] }[];
  shoppingItems: WithId<ShoppingItem>[];
  recipes: WithId<Recipe>[];
}

export interface ImportTarget {
  labels: WithId<Label>[];
  lists: WithId<List>[];
  ingredients: WithId<Ingredient>[];
}

/** Eine ID aus einem Namen, nur aus Zeichen, die in Firestore-Pfaden und Routen unverändert bleiben. */
const idFor = (name: string) =>
  `legacy-${normalizeName(name).replace(/[^a-z0-9]/gu, (char) => `_${char.codePointAt(0)?.toString(16)}`)}`;

const byText = (a: { text: string }, b: { text: string }) => a.text.localeCompare(b.text, 'de');

/**
 * Name und Menge eines alten Eintrags. Der Parser trennt Zusätze ab ("Brot, Butter", "Käse
 * (gerieben)"); die alten Listen kannten nur Text, deshalb bleiben sie hier Teil des Namens.
 */
function parseItem(text: string) {
  const { name, note, amount, unit } = parseIngredientLine(text);
  const fullName = [name, note].filter(Boolean).join(', ');
  return fullName ? { name: fullName, amount, unit } : { name: text.trim() };
}

export function planImport(
  households: LegacyHousehold[],
  target: ImportTarget,
  { personId, timestamp }: { personId: string; timestamp: (index: number) => TimestampLike },
): ImportPlan {
  const plan: ImportPlan = {
    labels: [],
    lists: [],
    listLabels: [],
    ingredients: [],
    ingredientLabels: [],
    shoppingItems: [],
    recipes: [],
  };
  // Aufsteigende Zeitstempel halten die Reihenfolge überall dort, wo nach Anlage sortiert wird.
  let created = 0;
  const now = () => timestamp(created++);

  const catalog = [...target.ingredients];
  /** Labels, die ein Artikel durch die Übernahme bekommt. */
  const gained = new Map<string, Set<string>>();

  function labelFor(name: string): string {
    const wanted = normalizeName(name);
    const existing = [...target.labels, ...plan.labels].find((label) => normalizeName(label.name) === wanted);
    if (existing) return existing.id;
    const label = { id: idFor(name), name: name.trim(), createdAt: now() };
    plan.labels.push(label);
    return label.id;
  }

  function addToList(name: string, labelId: string) {
    const wanted = normalizeName(name);
    // „Alle“ ist eingebaut und führt jedes Label von selbst.
    if (wanted === normalizeName(ALL_LIST_NAME)) return;
    if (plan.lists.some((list) => normalizeName(list.name) === wanted)) return;
    const existing = target.lists.find((list) => normalizeName(list.name) === wanted);
    if (!existing) plan.lists.push({ id: idFor(name), name: name.trim(), labelIds: [labelId], createdAt: now() });
    else if (!existing.labelIds.includes(labelId)) plan.listLabels.push({ listId: existing.id, labelIds: [labelId] });
  }

  function ingredientFor(name: string): string {
    const existing = findIngredient(name, catalog);
    if (existing) return existing.id;
    const ingredient = { id: idFor(name), ...newIngredient(name) };
    catalog.push(ingredient);
    plan.ingredients.push(ingredient);
    return ingredient.id;
  }

  function addLabels(ingredientId: string, labelIds: string[]) {
    gained.set(ingredientId, new Set([...(gained.get(ingredientId) ?? []), ...labelIds]));
  }

  for (const household of households) {
    // Beim Anwenden einer Vorlage hat die alte App ihren Namen als Tag vergeben. Das ist jetzt das Rezept.
    const templateNames = new Set(household.templates.map((template) => normalizeName(template.name)));
    const tagLabels = (tags: string[]) =>
      tags.filter((tag) => tag.trim() && !templateNames.has(normalizeName(tag))).map(labelFor);

    for (const list of household.lists) {
      const labelId = labelFor(list.name);
      addToList(list.name, labelId);
      for (const item of [...list.items].sort(byText)) {
        const { name, amount, unit } = parseItem(item.text);
        const ingredientId = ingredientFor(name);
        addLabels(ingredientId, [labelId, ...tagLabels(item.tags)]);
        if (item.checked) continue;
        plan.shoppingItems.push({
          id: `legacy-${item.id}`,
          ingredientId,
          ...(amount !== undefined ? { amount, unit } : {}),
          source: { type: 'manual' },
          checkedAt: null,
          createdAt: now(),
          createdBy: personId,
        });
      }
    }

    for (const template of household.templates) {
      const items = [...template.items].sort(byText);
      const lines = items.map((item) => lineFromText(item.text, catalog));
      const createdIds = new Map(newIngredients(lines).map((name) => [normalizeName(name), ingredientFor(name)]));
      const recipe = buildRecipe(
        emptyRecipe,
        { name: template.name, servings: emptyRecipe.ext.servings, source: '', note: '', steps: [], lines },
        createdIds,
      );
      recipe.ext.ingredients.forEach((entry, index) => addLabels(entry.ingredientId, tagLabels(items[index].tags)));
      plan.recipes.push({ ...recipe, id: `legacy-${template.id}`, createdAt: now() });
    }
  }

  // Neue Artikel tragen ihre Labels von Anfang an, vorhandene bekommen nur die fehlenden dazu.
  plan.ingredients = plan.ingredients.map((ingredient) => ({
    ...ingredient,
    labelIds: [...(gained.get(ingredient.id) ?? [])],
  }));
  for (const ingredient of target.ingredients) {
    const labelIds = [...(gained.get(ingredient.id) ?? [])].filter((id) => !ingredient.labelIds.includes(id));
    if (labelIds.length > 0) plan.ingredientLabels.push({ ingredientId: ingredient.id, labelIds });
  }
  return plan;
}
