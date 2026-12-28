import type { Checklist, ChecklistItem, Ingredient, ShoppingItem, WithId } from '../../../schema';
import { deleteIngredients, ingredientWrites, newIngredientId } from '../../catalog/api';
import { writeAll } from '../../core/firebase';
import { findIngredient, newIngredient, oncePerName } from '../../lib/catalog';
import { parseIngredientLine } from '../../lib/parseIngredientLine';
import { combineUndo, type Undo } from '../../lib/undo';
import { addShoppingItems, deleteShoppingItems, type NewShoppingItem } from '../shopping/api';
import { groupByIngredient, groupsAsText } from '../shopping/grouping';
import { addChecklistItems, deleteChecklistItems, type NewChecklistItem } from './api';

/**
 * Moving and copying entries between the lists of a household. An entry arrives as if it had been typed there: as
 * text on a list, as an item with an amount on the shopping list. Notes come along, and what is done stays done. Due
 * dates only exist on the lists that are not for shopping.
 */

/** Entries of one list, which is where they are moved from. */
export type Movable =
  | { type: 'shopping'; items: WithId<ShoppingItem>[] }
  | { type: 'checklist'; checklist: WithId<Checklist>; entries: WithId<ChecklistItem>[] };

/** One per row of the list. */
export function movedLines(source: Movable, ingredients: WithId<Ingredient>[]): NewChecklistItem[] {
  if (source.type === 'checklist') {
    return source.entries.map(({ text, note, dueOn, checkedAt, checkedBy }) => ({ text, note, dueOn, checkedAt, checkedBy }));
  }
  const catalog = new Map(ingredients.map((ingredient) => [ingredient.id, ingredient]));
  // Open and done entries for the same item are two rows.
  return [false, true].flatMap((done) =>
    groupByIngredient(source.items.filter((item) => !!item.checkedAt === done), catalog).map((group) => {
      const { checkedAt, checkedBy } = group.items[0];
      // The note has its own place there.
      const text = groupsAsText([{ ...group, notes: [] }]);
      return { text, note: group.notes.join(', ') || undefined, checkedAt, checkedBy };
    }),
  );
}

/** What a line means on the shopping list. Reads "200 g + 1 bunch Parsley", as `groupsAsText` writes it, as two amounts. */
function parseLine(text: string): { name: string; note?: string; amounts: Pick<NewShoppingItem, 'amount' | 'unit'>[] } {
  const parts = text.split(' + ').map(parseIngredientLine);
  const last = parts[parts.length - 1];
  const totals = last.name && parts.every((part, index) => part.amount && !part.name === index < parts.length - 1);
  const { name, note } = totals ? last : parseIngredientLine(text);
  const amounts = totals ? parts : [parseIngredientLine(text)];
  // Only an amount, e.g. "500 g": still an entry that must not get lost.
  if (!name) return { name: text, amounts: [{}] };
  return { name, note, amounts: amounts.map(({ amount, unit }) => ({ amount, unit })) };
}

/** `created`: the items the catalog does not have yet, with the ids that `items` refer to. */
export function asShoppingItems(
  lines: NewChecklistItem[],
  ingredients: WithId<Ingredient>[],
  newId: () => string,
): { items: NewShoppingItem[]; created: WithId<Ingredient>[] } {
  const created: WithId<Ingredient>[] = [];
  const itemFor = oncePerName((name) => {
    const ingredient = { id: newId(), ...newIngredient(name) };
    created.push(ingredient);
    return ingredient.id;
  });
  const items = lines.flatMap(({ text, note, checkedAt, checkedBy }) => {
    const { name, note: noteInText, amounts } = parseLine(text);
    const notes = [noteInText, note].filter(Boolean).join(', ');
    const ingredientId = findIngredient(name, ingredients)?.id ?? itemFor(name);
    return amounts.map((amount, index) => ({
      ingredientId,
      ...amount,
      // Several amounts are one row, which needs the note only once.
      note: (index === 0 && notes) || undefined,
      checkedAt,
      checkedBy,
    }));
  });
  return { items, created };
}

function addTo(
  householdId: string,
  listId: string | null,
  lines: NewChecklistItem[],
  ingredients: WithId<Ingredient>[],
  personId: string,
): Undo {
  if (listId !== null) return addChecklistItems(householdId, listId, lines, personId);
  const { items, created } = asShoppingItems(lines, ingredients, () => newIngredientId(householdId));
  writeAll(ingredientWrites(householdId, created));
  const removeItems = addShoppingItems(householdId, items, { type: 'manual' }, personId);
  return combineUndo(removeItems, () => void deleteIngredients(householdId, created));
}

/** Puts entries on another list, `null` for the shopping list. `keep`: they also stay where they are. */
export function moveEntries({
  householdId,
  source,
  to,
  keep,
  ingredients,
  personId,
}: {
  householdId: string;
  source: Movable;
  to: string | null;
  keep: boolean;
  ingredients: WithId<Ingredient>[];
  personId: string;
}): Undo {
  // Added first: if the app is closed in between, an entry is on both lists rather than on none.
  const takeBack = addTo(householdId, to, movedLines(source, ingredients), ingredients, personId);
  if (keep) return takeBack;
  const restore =
    source.type === 'shopping'
      ? deleteShoppingItems(householdId, source.items)
      : deleteChecklistItems(householdId, source.entries);
  return combineUndo(restore, takeBack);
}
