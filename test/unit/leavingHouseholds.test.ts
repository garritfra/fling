import { beforeEach, describe, expect, it, vi } from 'vitest';

type Doc = Record<string, unknown>;
/** Documents on the server by path. */
let server: Record<string, Doc>;
const online = { value: true };
const log: string[] = [];

interface FakeQuery {
  path: string;
  matches?: (data: Doc) => boolean;
}
const REMOVED = 'removed';

vi.mock('@react-native-firebase/firestore', () => ({
  Timestamp: { now: () => 'now' },
  arrayRemove: (uid: string) => ({ remove: uid }),
  deleteField: () => REMOVED,
  collection: (_db: unknown, ...path: string[]): FakeQuery => ({ path: path.join('/') }),
  doc: (_db: unknown, ...path: string[]) => path.join('/'),
  limit: () => undefined,
  where: (field: string, _operator: string, value: unknown) => (data: Doc) =>
    Array.isArray(data[field]) ? data[field].includes(value) : data[field] === value,
  query: ({ path }: FakeQuery, matches?: FakeQuery['matches']): FakeQuery => ({ path, matches }),
  waitForPendingWrites: () => (online.value ? Promise.resolve() : new Promise(() => {})),
  getDocsFromServer: async ({ path, matches = () => true }: FakeQuery) => {
    const docs = Object.entries(server)
      .filter(([at, data]) => at.slice(0, at.lastIndexOf('/')) === path && matches(data))
      .map(([at, data]) => ({ id: at.slice(at.lastIndexOf('/') + 1), ref: at, data: () => data }));
    return { docs, empty: docs.length === 0 };
  },
}));
vi.mock('../../src/core/firebase', async () => ({
  db: {},
  withTimeout: <T>(promise: Promise<T>, ms: number) =>
    Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('Timed out')), ms))]),
  commitInBatches: async (writes: ((batch: object) => void)[]) =>
    writes.forEach((write) =>
      write({
        update: (ref: string, data: Doc) => void log.push(`update ${ref} ${JSON.stringify(data)}`),
        delete: (ref: string) => void log.push(`delete ${ref}`),
      }),
    ),
}));
vi.mock('@react-native-firebase/auth', () => ({ deleteUser: async () => void log.push('delete the account') }));
vi.mock('../../src/core/auth', () => ({ forgetGoogleAccount: async () => {}, reauthenticate: async () => true, signOut: async () => {} }));
vi.mock('../../src/core/devices', () => ({ deleteDevices: async () => {} }));
vi.mock('../../src/core/feedback', () => ({ deleteFeedback: async () => {} }));
vi.mock('../../src/core/seed', () => ({ seedNewHousehold: async () => {} }));
vi.mock('../../src/core/linkToken', () => ({ newLinkToken: () => 'token' }));
vi.mock('../../src/core/useQuery', () => ({ useQuery: () => undefined }));

const { isEmptyHousehold } = await import('../../src/core/household');
const { deleteAccount } = await import('../../src/core/account');

beforeEach(() => {
  log.length = 0;
  online.value = true;
  server = {
    'households/new': { memberUids: ['garrit'] },
    'households/new/people/p1': { uid: 'garrit' },
    'households/new/labels/l1': {},
    'households/new/lists/all': {},
  };
});

describe('A household is empty', () => {
  it('with only what every household starts with', async () => {
    expect(await isEmptyHousehold('new')).toBe(true);
  });

  it.each(['ingredients', 'shoppingItems', 'recipes', 'recipeDrafts'])('unless there is something in %s', async (name) => {
    server[`households/new/${name}/x`] = {};
    expect(await isEmptyHousehold('new')).toBe(false);
  });

  it('only if the server confirms it', async () => {
    vi.useFakeTimers();
    online.value = false;
    const result = isEmptyHousehold('new');
    await vi.runAllTimersAsync();
    expect(await result).toBe(false);
    vi.useRealTimers();
  });
});

describe('Deleting an account', () => {
  const leave = '"memberUids":{"remove":"garrit"},"adminUids":{"remove":"garrit"}';

  it('marks households without other members as deleted and only leaves the others', async () => {
    Object.assign(server, {
      'households/shared': { memberUids: ['garrit', 'lia'] },
      'households/shared/people/p1': { uid: 'garrit' },
      'households/shared/people/p2': { uid: 'lia' },
      'households/shared/recipes/mine': { share: { sharedBy: 'p1' } },
      'households/shared/recipes/lias': { share: { sharedBy: 'p2' } },
      'households/shared/recipes/private': {},
      'households/other': { memberUids: ['lia'] },
    });
    expect(await deleteAccount({ uid: 'garrit' } as never, '', async () => void log.push('delete the legacy data'))).toBe(true);
    expect(log).toEqual([
      'delete the legacy data',
      'delete households/new/people/p1',
      `update households/new {${leave},"deletedAt":"now"}`,
      `update households/shared/recipes/mine {"share":"${REMOVED}"}`,
      'delete households/shared/people/p1',
      `update households/shared {${leave}}`,
      'delete the account',
    ]);
  });
});
