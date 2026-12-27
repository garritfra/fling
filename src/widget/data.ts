import type { Checklist, ChecklistItem, Household, Ingredient, Label, List, ShoppingItem, WithId } from '../../schema';
import { t } from '../i18n/core';
import { dayOf, shortDay } from '../lib/days';
import { ALL_LIST_ID, listLabelIds } from '../lib/lists';
import { screenPath } from '../lib/links';
import { withNote } from '../lib/note';
import { sortLists, splitEntries } from '../modules/checklists/entries';
import { buildListView, formatTotals } from '../modules/shopping/grouping';

/**
 * What the widget on the home screen shows. The native module `modules/fling-widget` stores it and draws it without
 * JavaScript, so it contains everything as text, in the language of the app. Matches `WidgetData.kt`.
 */
export interface WidgetData {
  householdId: string;
  lists: WidgetList[];
  texts: { switchList: string; add: string; added: string };
}

export interface WidgetList {
  /** `SHOPPING_LIST_ID` or the ID of a checklist. */
  id: string;
  name: string;
  /** Above the input, says where an entry goes. */
  addTitle: string;
  /** In the empty input. */
  addHint: string;
  /** The address of the list in the app. */
  path: string;
  /** The open entries in the order of the app. */
  entries: WidgetEntry[];
  /** Below the last entry, or instead of the entries. */
  note?: string;
}

export interface WidgetEntry {
  /** On the shopping list the ID of the item, because all of its entries are one row. */
  id: string;
  /** With the note in parentheses. */
  text: string;
  /** At the end of the row. On the other lists, the due date. */
  amount?: string;
}

export const SHOPPING_LIST_ID = 'shopping';

/** The system limits how much a widget can hold. Nobody scrolls further than this on the home screen. */
const MAX_ENTRIES = 100;

export interface WidgetSource {
  household: WithId<Household>;
  /** With several households, the name says which one it is. */
  severalHouseholds: boolean;
  ingredients: WithId<Ingredient>[];
  labels: WithId<Label>[];
  shops: WithId<List>[];
  shoppingItems: WithId<ShoppingItem>[];
  checklists: WithId<Checklist>[];
  checklistItems: WithId<ChecklistItem>[];
}

export function widgetData(source: WidgetSource): WidgetData {
  const { household, severalHouseholds } = source;
  const list = (id: string, name: string, addHint: string, path: string, entries: WidgetEntry[]): WidgetList => {
    const more = entries.length - MAX_ENTRIES;
    const note = entries.length === 0 ? t('shopping.empty') : more > 0 ? t('widget.more', { count: more }) : undefined;
    return {
      id,
      name,
      addTitle: severalHouseholds ? `${name} · ${household.name}` : name,
      addHint,
      path,
      entries: entries.slice(0, MAX_ENTRIES),
      ...(note ? { note } : {}),
    };
  };
  const today = dayOf(new Date());
  return {
    householdId: household.id,
    lists: [
      list(SHOPPING_LIST_ID, t('shopping.title'), t('shopping.placeholder'), '/', shoppingEntries(source)),
      ...sortLists(source.checklists).map(({ id, name }) =>
        list(
          id,
          name,
          t('lists.addEntry'),
          screenPath({ type: 'list', id }),
          splitEntries(source.checklistItems, id).open.map((entry) => ({
            id: entry.id,
            text: withNote(entry.text, entry.note),
            // Not "Today": nobody knows when this is looked at.
            ...(entry.dueOn ? { amount: shortDay(entry.dueOn, today) } : {}),
          })),
        ),
      ),
    ],
    // The name is filled in by the widget.
    texts: { switchList: t('widget.switchList'), add: t('common.add'), added: t('shopping.added') },
  };
}

/** In walking order, like the shop "All". */
function shoppingEntries({ shoppingItems, ingredients, labels, shops }: WidgetSource): WidgetEntry[] {
  const all = shops.find((shop) => shop.id === ALL_LIST_ID);
  const { sections, unlabeled } = buildListView(shoppingItems, ingredients, labels, listLabelIds(ALL_LIST_ID, all, labels));
  return [...sections.flatMap((section) => section.groups), ...unlabeled].map(({ ingredientId, name, totals, notes }) => {
    const amount = formatTotals(totals);
    return { id: ingredientId, text: withNote(name, notes.join(', ')), ...(amount ? { amount } : {}) };
  });
}
