import { describe, expect, it } from 'vitest';
import { MAX_WAIT_MS, QUIET_MS, addToBurst, type Burst } from '../../functions/src/burst';
import { addedMessage } from '../../functions/src/message';

describe('addToBurst', () => {
  it('waits until nothing was added for a while', () => {
    const first = addToBurst(undefined, 'a', 1_000);
    expect(first).toEqual({ itemIds: ['a'], startedAt: 1_000, dueAt: 1_000 + QUIET_MS });
    expect(addToBurst(first, 'b', 61_000)).toEqual({ itemIds: ['a', 'b'], startedAt: 1_000, dueAt: 61_000 + QUIET_MS });
  });

  it('does not wait longer than the maximum', () => {
    let burst: Burst | undefined;
    for (let now = 0; now < MAX_WAIT_MS; now += 60_000) burst = addToBurst(burst, String(now), now);
    expect(burst?.dueAt).toBe(MAX_WAIT_MS);
  });

  it('counts an event that is delivered twice once', () => {
    expect(addToBurst(addToBurst(undefined, 'a', 0), 'a', 5).itemIds).toEqual(['a']);
  });
});

describe('addedMessage', () => {
  const people = new Map([
    ['p1', { displayName: 'Garrit', uid: 'garrit' }],
    ['p2', { displayName: 'Lia', uid: 'lia' }],
    ['p3', { displayName: 'Tom', uid: 'tom' }],
  ]);
  const names = new Map(['Milk', 'Eggs', 'Bread', 'Salt', 'Rice', 'Tea'].map((name) => [name.toLowerCase(), name]));
  const by = (createdBy: string, ...ids: string[]) => ids.map((ingredientId) => ({ ingredientId, createdBy }));
  const message = (items: ReturnType<typeof by>, language: 'en' | 'de' = 'en') =>
    addedMessage('garrit', items, people, names, language);

  it('names the person and the items', () => {
    expect(message(by('p2', 'milk'))).toBe('Lia added Milk');
    expect(message(by('p2', 'milk', 'eggs', 'milk'))).toBe('Lia added Milk and Eggs');
    expect(message(by('p2', 'milk', 'eggs'), 'de')).toBe('Lia hat Milk und Eggs hinzugefügt');
  });

  it('shortens long lists', () => {
    expect(message(by('p2', 'milk', 'eggs', 'bread', 'salt'))).toBe('Lia added Milk, Eggs, Bread and Salt');
    expect(message(by('p2', 'milk', 'eggs', 'bread', 'salt', 'rice'))).toBe('Lia added Milk, Eggs, Bread and 2 more');
  });

  it('leaves out own additions', () => {
    expect(message([...by('p1', 'milk'), ...by('p2', 'eggs')])).toBe('Lia added Eggs');
    expect(message(by('p1', 'milk'))).toBeUndefined();
  });

  it('names everyone who added something', () => {
    expect(message([...by('p2', 'milk'), ...by('p3', 'eggs')])).toBe('Lia and Tom added Milk and Eggs');
    expect(message([...by('p2', 'milk'), ...by('p3', 'eggs')], 'de')).toBe('Lia und Tom haben Milk und Eggs hinzugefügt');
    expect(message(by('gone', 'milk'))).toBe('Someone added Milk');
  });

  it('skips items that no longer exist', () => {
    expect(message(by('p2', 'deleted'))).toBeUndefined();
  });
});
