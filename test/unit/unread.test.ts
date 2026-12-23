import { describe, expect, it } from 'vitest';
import { markSeen, unreadEntries } from '../../src/lib/unread';

const entry = (id: string, more: object = {}) => ({ id, createdBy: 'lia', checkedAt: null, ...more });
const ids = (entries: { id: string }[]) => entries.map(({ id }) => id);

describe('unreadEntries', () => {
  it('finds what others have added', () => {
    const items = [entry('old'), entry('new'), entry('mine', { createdBy: 'garrit' })];
    expect(ids(unreadEntries(items, ['old'], 'garrit'))).toEqual(['new']);
  });

  it('leaves out checked off and restored entries', () => {
    expect(unreadEntries([entry('a', { checkedAt: 1 }), entry('b', { restored: true })], [], 'garrit')).toEqual([]);
  });

  it('marks nothing the first time', () => {
    expect(unreadEntries([entry('a')], null, 'garrit')).toEqual([]);
  });
});

describe('markSeen', () => {
  it('keeps hidden entries unread and forgets deleted ones', () => {
    expect(markSeen([entry('old'), entry('shown'), entry('hidden')], ['old', 'deleted'], new Set(['shown']))).toEqual(['old', 'shown']);
  });

  it('starts with everything seen', () => {
    expect(markSeen([entry('a'), entry('b')], null, new Set(['a']))).toEqual(['a', 'b']);
  });
});
