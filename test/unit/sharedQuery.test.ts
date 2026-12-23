import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

interface FakeDoc {
  id: string;
  data: () => unknown;
}
interface FakeListener {
  options: { includeMetadataChanges: boolean };
  next: (snapshot: unknown) => void;
  fail: (error: Error) => void;
  stopped: boolean;
}

const listeners: FakeListener[] = [];

vi.mock('@react-native-firebase/firestore', () => ({
  onSnapshot: (_q: unknown, options: FakeListener['options'], next: FakeListener['next'], fail: FakeListener['fail']) => {
    const listener: FakeListener = { options, next, fail, stopped: false };
    listeners.push(listener);
    return () => {
      listener.stopped = true;
    };
  },
}));

const { queryState, subscribeToQuery } = await import('../../src/core/sharedQuery');

const Item = z.object({ name: z.string() });
const makeQuery = () => ({}) as never;
const doc = (id: string, name: unknown = id): FakeDoc => ({ id, data: () => ({ name }) });
const added = (d: FakeDoc) => ({ type: 'added', doc: d });

function emit(docs: FakeDoc[], changes: { type: string; doc: FakeDoc }[], fromCache = false, listener = listeners.at(-1)!) {
  listener.next({ docs, docChanges: () => changes, metadata: { fromCache } });
}

let stops: (() => void)[] = [];
function subscribe(key = 'items', onChange: () => void = () => {}, confirmed = false) {
  const stop = subscribeToQuery(key, makeQuery, Item, confirmed, onChange);
  stops.push(stop);
  return stop;
}

beforeEach(() => {
  listeners.length = 0;
  stops = [];
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  stops.forEach((stop) => stop());
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('shared queries', () => {
  it('uses one listener for all subscribers and stops it with the last one', () => {
    const first = vi.fn();
    const second = vi.fn();
    const stopFirst = subscribe('items', first);
    const stopSecond = subscribe('items', second);
    expect(listeners).toHaveLength(1);

    emit([doc('a')], [added(doc('a'))]);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);

    stopFirst();
    stopFirst();
    expect(listeners[0].stopped).toBe(false);
    stopSecond();
    expect(listeners[0].stopped).toBe(true);
    expect(queryState('items').loaded).toBe(false);
  });

  it('has the data ready for a component that subscribes later', () => {
    subscribe();
    emit([doc('a')], [added(doc('a'))]);
    expect(queryState('items')).toEqual({ data: [{ id: 'a', name: 'a' }], loaded: true, fromCache: false });
  });

  it('keeps unchanged documents and applies changes, removals and the new order', () => {
    subscribe();
    const [a, b, c] = [doc('a'), doc('b'), doc('c')];
    emit([a, b, c], [a, b, c].map(added));
    const before = queryState<{ name: string }>('items').data;

    const renamed = doc('b', 'new');
    emit([c, renamed], [{ type: 'removed', doc: a }, { type: 'modified', doc: renamed }]);
    const after = queryState<{ name: string }>('items').data;
    expect(after).toEqual([{ id: 'c', name: 'c' }, { id: 'b', name: 'new' }]);
    expect(after[0]).toBe(before[2]);
  });

  it('keeps the data when only the metadata changes, and stays silent when nothing does', () => {
    const onChange = vi.fn();
    subscribe('items', onChange, true);
    expect(listeners[0].options.includeMetadataChanges).toBe(true);
    emit([doc('a')], [added(doc('a'))], true);
    const { data } = queryState('items');

    emit([doc('a')], [], false);
    expect(queryState('items').fromCache).toBe(false);
    expect(queryState('items').data).toBe(data);
    expect(onChange).toHaveBeenCalledTimes(2);

    emit([doc('a')], [], false);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('reports an empty collection as loaded', () => {
    const onChange = vi.fn();
    subscribe('items', onChange);
    emit([], []);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(queryState('items')).toEqual({ data: [], loaded: true, fromCache: false });
  });

  it('skips invalid documents until they are valid', () => {
    subscribe();
    emit([doc('a'), doc('b', 1)], [added(doc('a')), added(doc('b', 1))]);
    expect(queryState('items').data).toEqual([{ id: 'a', name: 'a' }]);
    emit([doc('a'), doc('b')], [{ type: 'modified', doc: doc('b') }]);
    expect(queryState('items').data).toHaveLength(2);
  });

  it('listens again after an error and forgets documents that are gone since', () => {
    vi.useFakeTimers();
    subscribe();
    emit([doc('a'), doc('b')], [added(doc('a')), added(doc('b'))]);
    listeners[0].fail(new Error('denied'));
    expect(queryState('items').data).toHaveLength(2);

    vi.advanceTimersByTime(1_000);
    expect(listeners).toHaveLength(2);
    emit([doc('b')], [added(doc('b'))]);
    expect(queryState('items').data).toEqual([{ id: 'b', name: 'b' }]);
  });

  it('does not listen again once nobody is subscribed', () => {
    vi.useFakeTimers();
    const stop = subscribe();
    listeners[0].fail(new Error('denied'));
    stop();
    vi.advanceTimersByTime(60_000);
    expect(listeners).toHaveLength(1);
  });

  it('does nothing without a query', () => {
    stops.push(subscribeToQuery('none', () => null, Item, false, () => {}));
    expect(listeners).toHaveLength(0);
    expect(queryState('none').loaded).toBe(false);
  });
});
