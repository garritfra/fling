import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Checklist, ChecklistItem, WithId } from '../../schema';
import { ChecklistItem as ChecklistItemSchema } from '../../schema';
import {
  addChecklistItem,
  createChecklist,
  deleteChecklist,
  putItemsBack,
  setChecklistItemDue,
  setItemsChecked,
} from '../../src/modules/checklists/api';
import { entryText, isDue, openCounts, sortLists, splitEntries } from '../../src/modules/checklists/entries';

const written = new Map<string, object>();
let nextId = 0;
vi.mock('@react-native-firebase/firestore', () => ({
  Timestamp: { now: () => ({ toMillis: () => 100 }) },
  collection: (_db: unknown, ...path: string[]) => path.join('/'),
  doc: (parent: string, id = `new${++nextId}`) => ({ path: `${parent}/${id}`, id }),
  setDoc: async (ref: { path: string }, data: object) => void written.set(ref.path, data),
  updateDoc: async (ref: { path: string }, data: object) => void written.set(ref.path, { ...written.get(ref.path), ...data }),
  deleteField: () => 'deleted',
}));
vi.mock('../../src/core/firebase', () => ({
  db: {},
  fireAndForget: () => {},
  writeAll: (writes: ((batch: object) => void)[]) => {
    const batch = {
      set: (ref: { path: string }, data: object) => void written.set(ref.path, data),
      update: (ref: { path: string }, data: object) => void written.set(ref.path, { ...written.get(ref.path), ...data }),
      delete: (ref: { path: string }) => void written.delete(ref.path),
    };
    writes.forEach((write) => write(batch));
  },
}));
// Sharing has its own test.
vi.mock('../../src/modules/checklists/shareApi', () => ({ restoreListLink: () => {} }));

const at = (millis: number) => ({ toMillis: () => millis });
const item = (id: string, more: Partial<ChecklistItem> = {}): WithId<ChecklistItem> => ({
  id,
  checklistId: 'todo',
  text: id,
  createdAt: at(0),
  createdBy: 'lia',
  checkedAt: null,
  ...more,
});
const ids = (items: { id: string }[]) => items.map(({ id }) => id);

describe('Entries of a list', () => {
  it('keep the text as typed, on one line', () => {
    expect(entryText('  2 l milk ')).toBe('2 l milk');
    expect(entryText('Call\n the  landlord')).toBe('Call the landlord');
    expect(entryText(' \n ')).toBe('');
  });

  it('are split into open and done ones, the latest first', () => {
    const items = [
      item('old', { createdAt: at(1) }),
      item('new', { createdAt: at(2) }),
      item('doneFirst', { createdAt: at(4), checkedAt: at(5) }),
      item('doneLast', { createdAt: at(3), checkedAt: at(6) }),
      item('other', { checklistId: 'packing' }),
    ];
    const { open, done } = splitEntries(items, 'todo');
    expect(ids(open)).toEqual(['new', 'old']);
    expect(ids(done)).toEqual(['doneLast', 'doneFirst']);
  });

  it('with a due date come first, the earliest at the top', () => {
    const items = [
      item('old', { createdAt: at(1) }),
      item('new', { createdAt: at(9) }),
      item('friday', { createdAt: at(2), dueOn: '2027-01-08' }),
      item('overdue', { createdAt: at(3), dueOn: '2026-12-31' }),
      item('alsoFriday', { createdAt: at(4), dueOn: '2027-01-08' }),
    ];
    expect(ids(splitEntries(items, 'todo').open)).toEqual(['overdue', 'alsoFriday', 'friday', 'new', 'old']);
  });

  it('are due from their day on, until they are done', () => {
    const due = (more: Partial<ChecklistItem>) => isDue(item('a', more), '2027-01-08');
    expect(due({ dueOn: '2027-01-08' })).toBe(true);
    expect(due({ dueOn: '2026-12-31' })).toBe(true);
    expect(due({ dueOn: '2027-01-09' })).toBe(false);
    expect(due({ dueOn: '2027-01-08', checkedAt: at(1) })).toBe(false);
    expect(due({})).toBe(false);
  });

  it('only accept days that can be shown', () => {
    const valid = (dueOn: string) => ChecklistItemSchema.safeParse({ ...item('a'), dueOn }).success;
    expect(valid('2027-01-08')).toBe(true);
    for (const day of ['2027-13-01', '2027-01-32', '2027-1-8', 'tomorrow', '2027-01-08T08:00']) expect(valid(day)).toBe(false);
  });

  it('are counted while they are open', () => {
    const items = [item('a'), item('b'), item('c', { checkedAt: at(1) }), item('d', { checklistId: 'packing', checkedAt: at(1) })];
    expect([...openCounts(items)]).toEqual([['todo', 2]]);
  });
});

describe('Lists', () => {
  beforeEach(() => written.clear());

  it('are sorted by when they were created', () => {
    const list = (id: string, millis: number): WithId<Checklist> => ({ id, name: id, createdAt: at(millis) });
    expect(ids(sortLists([list('c', 2), list('b', 1), list('a', 2)]))).toEqual(['b', 'a', 'c']);
  });

  it('are created with their entries in separate collections', () => {
    const id = createChecklist('h1', ' To do ');
    expect(written.get(`households/h1/checklists/${id}`)).toMatchObject({ name: 'To do' });
    addChecklistItem('h1', id, '2 l milk', 'garrit');
    const [path] = [...written.keys()].filter((key) => key.includes('checklistItems'));
    expect(written.get(path)).toMatchObject({ checklistId: id, text: '2 l milk', createdBy: 'garrit', checkedAt: null });
  });

  it('keep the due date of an entry, if it has one', () => {
    addChecklistItem('h1', 'todo', 'Return the parcel', 'garrit', { id: 'a', dueOn: '2027-01-08' });
    addChecklistItem('h1', 'todo', 'Oil the doors', 'garrit', { id: 'b' });
    expect(written.get('households/h1/checklistItems/a')).toMatchObject({ dueOn: '2027-01-08' });
    // The security rules check the fields of guests' entries.
    expect(written.get('households/h1/checklistItems/b')).not.toHaveProperty('dueOn');
    setChecklistItemDue('h1', 'a', '2027-01-09');
    expect(written.get('households/h1/checklistItems/a')).toMatchObject({ dueOn: '2027-01-09' });
    setChecklistItemDue('h1', 'a', undefined);
    expect(written.get('households/h1/checklistItems/a')).toMatchObject({ dueOn: 'deleted' });
  });

  it('lose their due dates when all entries are put back, but not with undo', () => {
    const items = [item('a', { checkedAt: at(1), dueOn: '2027-01-08' }), item('b', { checkedAt: at(1) })];
    const undo = putItemsBack('h1', items, 'garrit');
    expect(written.get('households/h1/checklistItems/a')).toEqual({ checkedAt: null, dueOn: 'deleted' });
    expect(written.get('households/h1/checklistItems/b')).toEqual({ checkedAt: null });
    undo();
    expect(written.get('households/h1/checklistItems/a')).toMatchObject({ checkedBy: 'garrit', dueOn: '2027-01-08' });
    expect(written.get('households/h1/checklistItems/b')).not.toHaveProperty('dueOn');
  });

  it('are deleted with their entries, and come back with undo', () => {
    const list: WithId<Checklist> = { id: 'todo', name: 'To do', createdAt: at(0) };
    const { id, ...stored } = item('a', { checkedAt: at(1) });
    written.set('households/h1/checklists/todo', { name: 'To do' }).set(`households/h1/checklistItems/${id}`, stored);
    const undo = deleteChecklist('h1', list, [{ id, ...stored }]);
    expect(written.size).toBe(0);
    undo();
    expect(written.get('households/h1/checklists/todo')).toEqual({ name: 'To do', createdAt: list.createdAt });
    // Not new to the others.
    expect(written.get('households/h1/checklistItems/a')).toEqual({ ...stored, restored: true });
  });

  it('can be used again: done entries go back', () => {
    const items = [item('a', { checkedAt: at(1), checkedBy: 'lia' })];
    setItemsChecked('h1', items, false, 'garrit');
    expect(written.get('households/h1/checklistItems/a')).toEqual({ checkedAt: null });
    setItemsChecked('h1', items, true, 'garrit');
    expect(written.get('households/h1/checklistItems/a')).toMatchObject({ checkedBy: 'garrit' });
  });
});
