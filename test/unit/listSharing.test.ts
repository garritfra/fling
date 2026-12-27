import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Checklist, ListGuest, ListShare, WithId } from '../../schema';
import { createListLink, leaveList, removeGuests, restoreListLink } from '../../src/modules/checklists/shareApi';
import {
  enumerate,
  guestsOf,
  isShared,
  memberNames,
  namesOf,
  returningGuests,
  sameNames,
  shortName,
  type SharedList,
} from '../../src/modules/checklists/sharing';

const written = vi.hoisted((): { path: string; data: Record<string, unknown> }[] => []);
vi.mock('@react-native-firebase/firestore', () => ({
  arrayRemove: (...values: string[]) => ({ remove: values }),
  arrayUnion: (...values: string[]) => ({ add: values }),
  deleteField: () => 'deleted',
  doc: (parent: string, id: string) => ({ path: `${parent}/${id}` }),
  updateDoc: async ({ path }: { path: string }, data: Record<string, unknown>) => void written.push({ path, data }),
}));
vi.mock('../../src/core/firebase', () => {
  const write = ({ path }: { path: string }, data: Record<string, unknown>) => void written.push({ path, data });
  const writeAll = (writes: ((batch: object) => void)[]) => writes.forEach((run) => run({ set: write, update: write }));
  return { db: {}, auth: {}, fireAndForget: () => {}, writeAll, commitInBatches: async (writes: []) => writeAll(writes) };
});
vi.mock('../../src/core/paths', () => ({
  householdCollection: (householdId: string, name: string) => `households/${householdId}/${name}`,
  listLinkRef: (token: string) => ({ path: `listLinks/${token}` }),
}));
vi.mock('../../src/core/linkToken', () => ({ newLinkToken: () => 'new' }));
vi.mock('../../src/core/webOrigin', () => ({ webOrigin: '' }));
vi.mock('../../src/core/pendingLink', () => ({}));
vi.mock('../../src/core/session', () => ({}));
vi.mock('../../src/core/useQuery', () => ({}));

const guest = (id: string, name: string, more: Partial<ListGuest> = {}): ListGuest => ({ id, name, account: false, link: 'old', ...more });
const share: ListShare = {
  householdId: 'h1',
  sharedBy: 'garrit',
  link: 'old',
  members: { garrit: 'Garrit', lia: 'Lia' },
  guests: { tom: guest('tom', 'Tom'), tablet: guest('tom', 'Tom'), mia: guest('mia', 'Mia', { account: true }), gone: guest('gone', 'Ben') },
  guestUids: ['tom', 'mia', 'tablet'],
};
const plain: WithId<Checklist> = { id: 'todo', name: 'Party', createdAt: { toMillis: () => 0 } };
const shared: SharedList = { ...plain, share };

beforeEach(() => void (written.length = 0));

describe('Who uses a shared list', () => {
  it('counts someone with several devices once, and leaves out those without access', () => {
    expect(guestsOf(share)).toEqual([
      { id: 'tom', name: 'Tom', account: false, uids: ['tom', 'tablet'] },
      { id: 'mia', name: 'Mia', account: true, uids: ['mia'] },
    ]);
  });

  it('offers only guests without an account to come back by name', () => {
    expect(returningGuests(share)).toEqual([{ id: 'tom', name: 'Tom' }]);
  });

  it('keeps the names of those who left, for their entries', () => {
    expect([...namesOf(share)]).toEqual([['tom', 'Tom'], ['mia', 'Mia'], ['gone', 'Ben'], ['garrit', 'Garrit'], ['lia', 'Lia']]);
    expect(namesOf(undefined).size).toBe(0);
  });

  it('is shared with a link or with guests', () => {
    expect(isShared(plain)).toBe(false);
    expect(isShared(shared)).toBe(true);
    expect(isShared({ ...plain, share: { ...share, link: undefined } })).toBe(true);
    expect(isShared({ ...plain, share: { ...share, link: undefined, guestUids: [] } })).toBe(false);
  });

  it('tells guests only the names of those in the household who can open the list', () => {
    const people = [
      { id: 'garrit', displayName: 'Garrit', uid: 'u1' },
      { id: 'left', displayName: 'Ben', uid: 'u2' },
      { id: 'child', displayName: 'Ida' },
    ];
    expect(memberNames({ memberUids: ['u1'] }, people as never)).toEqual({ garrit: 'Garrit' });
    expect(sameNames({ a: 'A', b: 'B' }, { b: 'B', a: 'A' })).toBe(true);
    expect(sameNames({ a: 'A' }, { a: 'A', b: 'B' })).toBe(false);
    expect(sameNames({ a: 'A' }, { a: 'B' })).toBe(false);
  });

  it('writes names in a row', () => {
    expect(enumerate([], ' and ')).toBe('');
    expect(enumerate(['Tom'], ' and ')).toBe('Tom');
    expect(enumerate(['Tom', 'Mia', 'Ben'], ' and ')).toBe('Tom, Mia and Ben');
    expect(shortName('Mia')).toBe('Mia');
    expect(shortName('Anna-Lena Maria Schmidt')).toBe('Anna\u2011Lena\u00a0Maria…');
  });
});

describe('Sharing a list', () => {
  it('describes the list where the link leads, without what else is on it', async () => {
    expect(await createListLink('h1', plain, 'garrit', { garrit: 'Garrit' })).toBe('new');
    expect(written).toEqual([
      {
        path: 'households/h1/checklists/todo',
        data: { share: { householdId: 'h1', sharedBy: 'garrit', members: { garrit: 'Garrit' }, link: 'new', guests: {}, guestUids: [] } },
      },
      { path: 'listLinks/new', data: { householdId: 'h1', checklistId: 'todo', listName: 'Party', inviterName: 'Garrit', guests: [] } },
    ]);
  });

  it('leaves the guests alone when the link is turned on again', async () => {
    await createListLink('h1', shared, 'lia', share.members);
    expect(written[0].data).toEqual({ 'share.link': 'new', 'share.sharedBy': 'lia', 'share.members': share.members });
    expect(written[1].data).toMatchObject({ inviterName: 'Lia', guests: [{ id: 'tom', name: 'Tom' }] });
  });

  it('turns off the link along with removing someone, and undoes both', () => {
    const undo = removeGuests('h1', shared, ['tom', 'tablet']);
    expect(written).toEqual([
      { path: 'households/h1/checklists/todo', data: { 'share.guestUids': { remove: ['tom', 'tablet'] }, 'share.link': 'deleted' } },
    ]);
    written.length = 0;
    undo();
    expect(written.map(({ path }) => path)).toEqual(['households/h1/checklists/todo', 'listLinks/old']);
    expect(written[0].data).toEqual({ 'share.guestUids': { add: ['tom', 'tablet'] }, 'share.link': 'old' });
  });

  it('brings back the link of a deleted list, if there was one', () => {
    restoreListLink('h1', plain);
    expect(written).toEqual([]);
    restoreListLink('h1', shared);
    expect(written.map(({ path }) => path)).toEqual(['listLinks/old']);
  });

  it('is left on both devices', async () => {
    await leaveList(shared, 'tablet');
    expect(written[0].data).toEqual({ 'share.guestUids': { remove: ['tablet', 'tom'] } });
  });
});
