import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Checklist, ChecklistItem, WithId } from '../../schema';
import { addChecklistItem, createChecklist, deleteChecklist, setItemsChecked } from '../../src/modules/checklists/api';
import { entryText, openCounts, sortLists, splitEntries } from '../../src/modules/checklists/entries';

const written = new Map<string, object>();
let nextId = 0;
vi.mock('@react-native-firebase/firestore', () => ({
  Timestamp: { now: () => ({ toMillis: () => 100 }) },
  collection: (_db: unknown, ...path: string[]) => path.join('/'),
  doc: (parent: string, id = `new${++nextId}`) => ({ path: `${parent}/${id}`, id }),
  setDoc: async (ref: { path: string }, data: object) => void written.set(ref.path, data),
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
