import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Household } from '../../schema';
import { AssistantError } from '../../src/assistant/error';
import { openActiveHousehold } from '../../src/assistant/household';
import { createIngredient } from '../../src/catalog/api';
import { setCurrentLanguage } from '../../src/i18n/core';
import { newIngredient } from '../../src/lib/catalog';
import { dayOf, shortDay } from '../../src/lib/days';
import { addChecklistItem, setItemsChecked } from '../../src/modules/checklists/api';
import { addShoppingItems, setChecked } from '../../src/modules/shopping/api';
import { widgetActions } from '../../src/widget/actions';
import { SHOPPING_LIST_ID, widgetData, type WidgetData, type WidgetSource } from '../../src/widget/data';

const time = (ms: number) => ({ toMillis: () => ms });
const at = time(0);
const data: Record<string, { id: string; checkedAt?: unknown }[]> = {};
const read = vi.fn(async (name: string, _schema: unknown, scope?: string) =>
  (data[name] ?? []).filter((d) => scope !== 'open' || !d.checkedAt),
);

vi.mock('@react-native-firebase/firestore', () => ({}));
vi.mock('../../src/catalog/api', () => ({ createIngredient: vi.fn((_: string, name: string) => `new-${name}`) }));
vi.mock('../../src/modules/shopping/api', () => ({ addShoppingItems: vi.fn(), setChecked: vi.fn() }));
vi.mock('../../src/modules/checklists/api', () => ({ addChecklistItem: vi.fn(), setItemsChecked: vi.fn() }));
vi.mock('../../src/assistant/household', () => ({ openActiveHousehold: vi.fn(), syncWrites: async () => undefined }));

const manual = { source: { type: 'manual' }, createdAt: at, createdBy: 'p1' };
const household = (id: string, name: string) => ({ id, name }) as Household & { id: string };

function source(changes: Partial<WidgetSource> = {}): WidgetSource {
  return {
    household: household('h1', 'Home'),
    severalHouseholds: false,
    ingredients: data.ingredients,
    labels: data.labels,
    shops: data.lists,
    shoppingItems: data.shoppingItems,
    checklists: data.checklists,
    checklistItems: data.checklistItems,
    ...changes,
  } as WidgetSource;
}

beforeEach(() => {
  vi.clearAllMocks();
  setCurrentLanguage('en');
  vi.mocked(openActiveHousehold).mockImplementation(async (_, id = 'h1') => ({
    household: household(id, 'Home'),
    me: { id: `p-${id}`, displayName: 'Garrit' },
    severalHouseholds: false,
    read: read as never,
  }));
  Object.assign(data, {
    labels: [
      { id: 'dairy', name: 'Dairy', createdAt: at },
      { id: 'bakery', name: 'Bakery', createdAt: at },
    ],
    lists: [{ id: 'all', name: '', labelIds: ['bakery', 'dairy'], createdAt: at }],
    ingredients: [
      { id: 'butter', ...newIngredient('Butter', ['dairy']) },
      { id: 'candles', ...newIngredient('Candles') },
      { id: 'milk', ...newIngredient('Milk', ['dairy']) },
      { id: 'rolls', ...newIngredient('Rolls', ['bakery']) },
    ],
    shoppingItems: [
      { id: 'a', ingredientId: 'milk', amount: 1000, unit: 'ml', ...manual },
      { id: 'b', ingredientId: 'milk', amount: 500, unit: 'ml', ...manual },
      { id: 'c', ingredientId: 'candles', ...manual },
      { id: 'd', ingredientId: 'rolls', amount: 4, unit: 'stk', ...manual },
      { id: 'e', ingredientId: 'butter', checkedAt: at, ...manual },
    ],
    checklists: [
      { id: 'packing', name: 'Packing', createdAt: time(2) },
      { id: 'todos', name: 'To-dos', createdAt: time(1) },
    ],
    checklistItems: [
      { id: 'x', checklistId: 'todos', text: 'Oil the doors', createdAt: time(1), createdBy: 'p1' },
      { id: 'y', checklistId: 'todos', text: 'Skirting boards', createdAt: time(2), createdBy: 'p1' },
      { id: 'z', checklistId: 'todos', text: 'Done already', createdAt: time(3), createdBy: 'p1', checkedAt: at },
    ],
  });
});

describe('what the widget shows', () => {
  it('has the shopping list in walking order, with totals', () => {
    const [shopping] = widgetData(source()).lists;
    expect(shopping).toMatchObject({ id: SHOPPING_LIST_ID, name: 'Shopping list', path: '/' });
    expect(shopping.entries).toEqual([
      { id: 'rolls', text: 'Rolls', amount: '4 pcs.' },
      { id: 'milk', text: 'Milk', amount: '1.5 l' },
      { id: 'candles', text: 'Candles' },
    ]);
    expect(shopping.note).toBeUndefined();
  });

  it('has the other lists like the app: the oldest list and the latest entry first', () => {
    const [, todos, packing] = widgetData(source()).lists;
    expect(todos).toMatchObject({ id: 'todos', path: '/lists/todos' });
    expect(todos.entries.map((entry) => entry.text)).toEqual(['Skirting boards', 'Oil the doors']);
    expect(packing).toMatchObject({ entries: [], note: 'The list is empty.' });
  });

  it('writes out when an entry is due, because it does not know when it is looked at', () => {
    const today = dayOf(new Date());
    const items = data.checklistItems.map((item) => (item.id === 'x' ? { ...item, dueOn: today } : item));
    const [, todos] = widgetData(source({ checklistItems: items as never })).lists;
    expect(todos.entries).toEqual([
      { id: 'x', text: 'Oil the doors', amount: shortDay(today, today) },
      { id: 'y', text: 'Skirting boards' },
    ]);
    expect(todos.entries[0].amount).not.toBe('Today');
  });

  it('has notes in parentheses', () => {
    const withNotes = (entries: object[]) => entries.map((entry) => ({ ...entry, note: 'not today' })) as never;
    const { lists } = widgetData(
      source({ shoppingItems: withNotes(data.shoppingItems), checklistItems: withNotes(data.checklistItems) }),
    );
    expect(lists[0].entries[1]).toEqual({ id: 'milk', text: 'Milk (not today)', amount: '1.5 l' });
    expect(lists[1].entries[0].text).toBe('Skirting boards (not today)');
  });

  it('says what does not fit', () => {
    const many = Array.from({ length: 103 }, (_, i) => ({ ...data.checklistItems[0], id: `${i}` }));
    const [, todos] = widgetData(source({ checklistItems: many as never })).lists;
    expect(todos.entries).toHaveLength(100);
    expect(todos.note).toBe('3 more in Pudding');
  });

  it('names the household when adding if there are several', () => {
    expect(widgetData(source()).lists[0].addTitle).toBe('Shopping list');
    expect(widgetData(source({ severalHouseholds: true })).lists[0].addTitle).toBe('Shopping list · Home');
  });
});

describe('syncWidget', () => {
  const nothing = { householdId: 'h1', checked: [], added: [] };

  it('only reads if nothing was changed', async () => {
    const result = (await widgetActions.syncWidget(nothing)) as WidgetData;
    expect(result.lists.map((list) => list.id)).toEqual([SHOPPING_LIST_ID, 'todos', 'packing']);
    expect(setChecked).not.toHaveBeenCalled();
    expect(addShoppingItems).not.toHaveBeenCalled();
  });

  it('checks off all open entries of an item, and entries of other lists', async () => {
    await widgetActions.syncWidget({
      ...nothing,
      checked: [
        { listId: SHOPPING_LIST_ID, id: 'milk' },
        { listId: 'todos', id: 'y' },
        { listId: 'todos', id: 'deleted-meanwhile' },
      ],
    });
    const [, items, checked, personId] = vi.mocked(setChecked).mock.calls[0];
    expect([items.map((item) => item.id), checked, personId]).toEqual([['a', 'b'], true, 'p-h1']);
    expect(vi.mocked(setItemsChecked).mock.calls[0][1].map((entry) => entry.id)).toEqual(['y']);
  });

  it('adds with the given IDs, recognizes amounts and notes and creates an unknown item once', async () => {
    await widgetActions.syncWidget({
      ...nothing,
      added: [
        { listId: SHOPPING_LIST_ID, id: 'i1', text: '2 l milk (fresh)' },
        { listId: SHOPPING_LIST_ID, id: 'i2', text: 'Bread' },
        { listId: SHOPPING_LIST_ID, id: 'i3', text: '2 bread' },
        { listId: 'todos', id: 'i4', text: ' 2 l  milk ' },
      ],
    });
    expect(createIngredient).toHaveBeenCalledTimes(1);
    expect(vi.mocked(addShoppingItems).mock.calls[0][1]).toMatchObject([
      { id: 'i1', ingredientId: 'milk', amount: 2000, unit: 'ml', note: 'fresh' },
      { id: 'i2', ingredientId: 'new-Bread' },
      { id: 'i3', ingredientId: 'new-Bread', amount: 2 },
    ]);
    expect(addChecklistItem).toHaveBeenCalledWith('h1', 'todos', '2 l milk', 'p-h1', { id: 'i4' });
  });

  it('changes the household the widget showed, but returns the active one', async () => {
    const result = await widgetActions.syncWidget({ ...nothing, householdId: 'h2', checked: [{ listId: 'todos', id: 'y' }] });
    expect(vi.mocked(setItemsChecked).mock.calls[0][0]).toBe('h2');
    expect(result).toMatchObject({ householdId: 'h1' });
  });

  it('asks the server for all items only if one is unknown', async () => {
    const reads = () => read.mock.calls.filter(([name]) => name === 'ingredients').map(([, , scope]) => scope);
    await widgetActions.syncWidget(nothing);
    expect(reads()).toEqual(['cached']);
    data.shoppingItems.push({ id: 'f', ingredientId: 'unknown', ...manual } as never);
    read.mockClear();
    await widgetActions.syncWidget(nothing);
    expect(reads()).toEqual(['cached', undefined]);
  });

  it('shows nothing if nobody is signed in, and reports other errors', async () => {
    vi.mocked(openActiveHousehold).mockRejectedValueOnce(new AssistantError('notReady', ''));
    expect(await widgetActions.syncWidget(nothing)).toEqual({});
    vi.mocked(openActiveHousehold).mockRejectedValueOnce(new Error('Broken'));
    await expect(widgetActions.syncWidget(nothing)).rejects.toThrow('Broken');
  });
});
