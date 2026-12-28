import { z } from 'zod';
import { Checklist, ChecklistItem, Ingredient, Label, List, ShoppingItem, type WithId } from '../../schema';
import { AssistantError } from '../assistant/error';
import { openActiveHousehold, syncWrites, type AssistantHousehold } from '../assistant/household';
import { createIngredient } from '../catalog/api';
import { findIngredient, oncePerName } from '../lib/catalog';
import { parseIngredientLine } from '../lib/parseIngredientLine';
import { addChecklistItem, setItemsChecked } from '../modules/checklists/api';
import { entryText } from '../modules/checklists/entries';
import { addShoppingItems, setChecked } from '../modules/shopping/api';
import { SHOPPING_LIST_ID, widgetData, type WidgetData } from './data';

/** What was tapped and typed in the widget. Matches `SyncWorker.kt`. */
const ChangesSchema = z.object({
  /** The household the widget showed. Another one may be active by now. */
  householdId: z.string().optional(),
  checked: z.array(z.object({ listId: z.string(), id: z.string() })),
  /** The ID becomes the ID of the entry, so that nothing is added twice if Android repeats this. */
  added: z.array(z.object({ listId: z.string(), id: z.string(), text: z.string() })),
});
type Changes = z.infer<typeof ChangesSchema>;

async function checkOff({ household, me, read }: AssistantHousehold, checked: Changes['checked']): Promise<void> {
  const idsOf = (shopping: boolean) =>
    new Set(checked.filter(({ listId }) => (listId === SHOPPING_LIST_ID) === shopping).map(({ id }) => id));
  const itemIds = idsOf(true);
  if (itemIds.size > 0) {
    const items = await read('shoppingItems', ShoppingItem, 'open');
    setChecked(household.id, items.filter((item) => itemIds.has(item.ingredientId)), true, me.id);
  }
  const entryIds = idsOf(false);
  if (entryIds.size > 0) {
    const entries = await read('checklistItems', ChecklistItem, 'open');
    setItemsChecked(household.id, entries.filter((entry) => entryIds.has(entry.id)), true, me.id);
  }
}

/** As in the app: amounts and notes are recognized on the shopping list, and unknown items are created without a label. */
async function add({ household, me, read }: AssistantHousehold, added: Changes['added']): Promise<void> {
  const lines = added
    .filter(({ listId }) => listId === SHOPPING_LIST_ID)
    .map(({ id, text }) => ({ id, ...parseIngredientLine(text) }))
    .filter(({ name }) => name);
  if (lines.length > 0) {
    const ingredients = await read('ingredients', Ingredient, 'cached');
    const itemFor = oncePerName((name) => createIngredient(household.id, name));
    addShoppingItems(
      household.id,
      lines.map(({ id, name, amount, unit, note }) => ({
        id,
        ingredientId: findIngredient(name, ingredients)?.id ?? itemFor(name),
        amount,
        unit,
        note,
      })),
      { type: 'manual' },
      me.id,
    );
  }
  for (const { listId, id, text } of added) {
    const entry = entryText(text);
    if (listId !== SHOPPING_LIST_ID && entry) addChecklistItem(household.id, listId, entry, me.id, { id });
  }
}

/**
 * The current state for the widget. Only what changes often comes from the server, because this runs regularly and
 * Firebase counts every document.
 */
async function readData({ household, severalHouseholds, read }: AssistantHousehold): Promise<WidgetData> {
  const [shoppingItems, checklists, checklistItems, cached, labels, shops] = await Promise.all([
    read('shoppingItems', ShoppingItem, 'open'),
    read('checklists', Checklist),
    read('checklistItems', ChecklistItem, 'open'),
    read('ingredients', Ingredient, 'cached'),
    read('labels', Label, 'cached'),
    read('lists', List, 'cached'),
  ]);
  const known = new Set(cached.map(({ id }: WithId<Ingredient>) => id));
  // Someone else has added an item that this device has never seen.
  const ingredients = shoppingItems.every((item) => known.has(item.ingredientId)) ? cached : await read('ingredients', Ingredient);
  return widgetData({ household, severalHouseholds, ingredients, labels, shops, shoppingItems, checklists, checklistItems });
}

export const widgetActions = {
  /** Applies the changes and returns what the widget shows from now on. Nothing if nobody is signed in. */
  async syncWidget(params: unknown): Promise<WidgetData | object> {
    const { householdId, checked, added } = ChangesSchema.parse(params);
    try {
      const active = await openActiveHousehold('shopping');
      if (checked.length > 0 || added.length > 0) {
        const shown = householdId && householdId !== active.household.id ? await openActiveHousehold('shopping', householdId) : active;
        // Adding comes last: something that was just checked off and is needed again has to stay open.
        await checkOff(shown, checked);
        await add(shown, added);
        await syncWrites();
      }
      return await readData(active);
    } catch (error) {
      if (error instanceof AssistantError && error.code === 'notReady') return {};
      throw error;
    }
  },
};
