import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Checklist, ChecklistItem, Ingredient, ShoppingItem, WithId } from '../../schema';
import { setCurrentLanguage } from '../../src/i18n/core';
import { newIngredient } from '../../src/lib/catalog';
import { splitEntries } from '../../src/modules/checklists/entries';
import { asShoppingItems, moveEntries, movedLines } from '../../src/modules/checklists/moving';

const stored = new Map<string, object>();
let nextId = 0;
vi.mock('@react-native-firebase/firestore', () => {
  const at = (millis: number) => ({ toMillis: () => millis });
  return {
    Timestamp: { now: () => at(1000), fromMillis: at },
    collection: (_db: unknown, ...path: string[]) => path.join('/'),
    doc: (parent: string, id = `new${++nextId}`) => ({ path: `${parent}/${id}`, id }),
    writeBatch: () => ({ ...batch, commit: async () => undefined }),
  };
});
vi.mock('../../src/core/firebase', () => ({
  db: {},
  fireAndForget: () => {},
  writeAll: (writes: ((target: typeof batch) => void)[]) => writes.forEach((write) => write(batch)),
}));
vi.mock('../../src/modules/checklists/shareApi', () => ({ restoreListLink: () => {} }));
const batch = {
  set: (ref: { path: string }, data: object) => void stored.set(ref.path, data),
  delete: (ref: { path: string }) => void stored.delete(ref.path),
};

const at = (millis: number) => ({ toMillis: () => millis });
const catalog: WithId<Ingredient>[] = [
  { id: 'milk', ...newIngredient('Milk') },
  { id: 'parsley', ...newIngredient('Parsley') },
];
const shoppingItem = (id: string, ingredientId: string, more: Partial<ShoppingItem> = {}): WithId<ShoppingItem> => ({
  id,
  ingredientId,
  source: { type: 'recipe', recipeId: 'r1' },
  createdAt: at(1),
  createdBy: 'lia',
  checkedAt: null,
  ...more,
});
const entry = (id: string, text: string, more: Partial<ChecklistItem> = {}): WithId<ChecklistItem> => ({
  id,
  checklistId: 'party',
  text,
  createdAt: at(1),
  createdBy: 'mia',
  checkedAt: null,
  ...more,
});
const party: WithId<Checklist> = { id: 'party', name: 'Party', createdAt: at(0) };

/** Everything in a collection. */
const all = <T>(name: string) =>
  [...stored].filter(([path]) => path.startsWith(`households/h1/${name}/`)).map(([path, data]) => ({ id: path.split('/')[3], ...data }) as WithId<T>);
function put(name: string, docs: WithId<object>[]) {
  docs.forEach(({ id, ...data }) => stored.set(`households/h1/${name}/${id}`, data));
}
const move = (more: Pick<Parameters<typeof moveEntries>[0], 'source' | 'to'> & { keep?: boolean }) =>
  moveEntries({ householdId: 'h1', keep: false, ingredients: catalog, personId: 'garrit', ...more });

beforeEach(() => {
  stored.clear();
  setCurrentLanguage('en');
});

describe('From the shopping list to another list', () => {
  const items = [
    shoppingItem('a', 'milk', { amount: 1500, unit: 'ml' }),
    shoppingItem('b', 'milk', { amount: 500, unit: 'ml' }),
    shoppingItem('c', 'parsley'),
  ];

  it('turns each row into a line of text and says nothing about the recipe', () => {
    put('shoppingItems', items);
    move({ source: { type: 'shopping', items }, to: 'party' });
    expect(all('shoppingItems')).toEqual([]);
    const entries = all<ChecklistItem>('checklistItems');
    expect(splitEntries(entries, 'party').open.map(({ text }) => text)).toEqual(['2 l Milk', 'Parsley']);
    expect(entries[1]).toEqual({
      id: entries[1].id,
      checklistId: 'party',
      text: 'Parsley',
      createdAt: { toMillis: expect.any(Function) },
      createdBy: 'garrit',
      checkedAt: null,
    });
  });

  it('keeps open and done entries for the same item apart', () => {
    const mixed = [items[0], shoppingItem('d', 'milk', { checkedAt: at(5), checkedBy: 'lia' })];
    expect(movedLines({ type: 'shopping', items: mixed }, catalog)).toMatchObject([
      { text: '1.5 l Milk', checkedAt: null },
      { text: 'Milk', checkedBy: 'lia' },
    ]);
  });

  it('takes the notes along, next to the text', () => {
    const noted = [shoppingItem('a', 'milk', { amount: 2000, unit: 'ml', note: 'fresh' }), shoppingItem('b', 'milk', { note: 'organic' })];
    move({ source: { type: 'shopping', items: noted }, to: 'party' });
    expect(all('checklistItems')).toMatchObject([{ text: '2 l Milk', note: 'fresh, organic' }]);
  });

  it('can be undone', () => {
    put('shoppingItems', items);
    move({ source: { type: 'shopping', items }, to: 'party' })();
    expect(all('checklistItems')).toEqual([]);
    expect(all('shoppingItems')).toEqual(items.map((item) => ({ ...item, restored: true })));
  });

  it('leaves everything where it is when copying, also after undo', () => {
    put('shoppingItems', items);
    const undo = move({ source: { type: 'shopping', items }, to: 'party', keep: true });
    expect(all('shoppingItems')).toEqual(items);
    expect(all('checklistItems')).toHaveLength(2);
    undo();
    expect(all('shoppingItems')).toEqual(items);
    expect(all('checklistItems')).toEqual([]);
  });
});

describe('From another list to the shopping list', () => {
  const source = (...entries: WithId<ChecklistItem>[]) => ({ type: 'checklist' as const, checklist: party, entries });

  it('recognizes amounts and items', () => {
    move({ source: source(entry('a', '2 l milk')), to: null });
    expect(all('ingredients')).toEqual([]);
    expect(all('shoppingItems')).toMatchObject([
      { ingredientId: 'milk', amount: 2000, unit: 'ml', checkedAt: null, createdBy: 'garrit', source: { type: 'manual' } },
    ]);
  });

  it('creates an unknown item once, and undo removes it again', () => {
    const entries = [entry('a', 'Charcoal'), entry('b', '2 charcoal')];
    put('checklistItems', entries);
    const undo = move({ source: source(...entries), to: null });
    const [created, ...others] = all<Ingredient>('ingredients');
    expect(others).toEqual([]);
    expect(created).toMatchObject({ name: 'Charcoal', labelIds: [] });
    expect(all<ShoppingItem>('shoppingItems').map((item) => item.ingredientId)).toEqual([created.id, created.id]);
    undo();
    expect(all('ingredients')).toEqual([]);
    expect(all('shoppingItems')).toEqual([]);
    expect(all('checklistItems')).toHaveLength(2);
  });

  it('takes notes along, also those in the text, and only once per row', () => {
    const notes = (text: string, note?: string) => asShoppingItems([{ text, note }], catalog, () => 'new').items.map((item) => item.note);
    expect(notes('2 l milk', 'fresh')).toEqual(['fresh']);
    expect(notes('2 l milk (organic)', 'fresh')).toEqual(['organic, fresh']);
    expect(notes('200 g + 1 bunch parsley', 'flat')).toEqual(['flat', undefined]);
    expect(notes('milk')).toEqual([undefined]);
  });

  it('keeps what is done done', () => {
    move({ source: source(entry('a', 'Milk', { checkedAt: at(7), checkedBy: 'mia' })), to: null });
    const [item] = all<ShoppingItem>('shoppingItems');
    expect(item.checkedAt?.toMillis()).toBe(7);
    expect(item.checkedBy).toBe('mia');
  });

  const read = (text: string) => {
    const { items, created } = asShoppingItems([{ text }], catalog, () => 'new');
    return { items: items.map(({ ingredientId, amount, unit }) => [ingredientId, amount, unit]), created: created.map(({ name }) => name) };
  };

  it('reads what was written there from the shopping list, in both languages', () => {
    const items = [
      shoppingItem('a', 'parsley', { amount: 200, unit: 'g' }),
      shoppingItem('b', 'parsley', { amount: 1, unit: 'bund' }),
      shoppingItem('c', 'parsley', { amount: 3, unit: 'stk' }),
    ];
    for (const language of ['en', 'de'] as const) {
      setCurrentLanguage(language);
      const [{ text }] = movedLines({ type: 'shopping', items }, catalog);
      expect(text).toContain(' + ');
      const amounts = read(text);
      expect(amounts.created).toEqual([]);
      expect(amounts.items).toHaveLength(3);
      expect(amounts.items).toEqual(expect.arrayContaining([['parsley', 200, 'g'], ['parsley', 1, 'bund'], ['parsley', 3, 'stk']]));
    }
  });

  it('never loses an entry', () => {
    expect(read('Salt + pepper')).toEqual({ items: [['new', undefined, undefined]], created: ['Salt + pepper'] });
    expect(read('500 g')).toEqual({ items: [['new', undefined, undefined]], created: ['500 g'] });
  });
});

describe('Between two lists', () => {
  it('takes the due date along, which the shopping list does not have', () => {
    const source = { type: 'checklist' as const, checklist: party, entries: [entry('a', 'Milk', { dueOn: '2027-01-08' })] };
    move({ source, to: 'trip' });
    expect(all('checklistItems')).toMatchObject([{ checklistId: 'trip', dueOn: '2027-01-08' }]);
    move({ source, to: null });
    expect(all('shoppingItems')[0]).not.toHaveProperty('dueOn');
  });

  it('keeps text and order, and arrives above what is there', () => {
    const entries = [entry('a', '2 l milk'), entry('b', 'Speaker', { note: 'with cable' })];
    put('checklistItems', [...entries, entry('c', 'Tent', { checklistId: 'trip' })]);
    move({ source: { type: 'checklist', checklist: party, entries }, to: 'trip' });
    expect(splitEntries(all('checklistItems'), 'trip').open.map(({ text }) => text)).toEqual(['2 l milk', 'Speaker', 'Tent']);
    expect(splitEntries(all('checklistItems'), 'party').open).toEqual([]);
    expect(all('checklistItems')).toContainEqual(expect.objectContaining({ text: 'Speaker', note: 'with cable' }));
  });
});
