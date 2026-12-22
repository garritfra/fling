import { onSnapshot, type Query } from '@react-native-firebase/firestore';
import type { z } from 'zod';
import type { WithId } from '../../schema';

export interface QueryState<T> {
  data: WithId<T>[];
  /** At least one snapshot has arrived (possibly from the cache). */
  loaded: boolean;
  /** The last snapshot came from the local cache, not from the server. */
  fromCache: boolean;
}

const RETRY_MIN_MS = 1_000;
const RETRY_MAX_MS = 60_000;

const initial: QueryState<never> = { data: [], loaded: false, fromCache: true };

interface SharedQuery {
  state: QueryState<unknown>;
  subscribers: Set<() => void>;
  stop: () => void;
}

/**
 * One Firestore listener per key, shared by all components. This matters because
 * react-native-firebase sends the whole collection to JavaScript with every snapshot, once per
 * listener: with one listener per component, a single tap was parsed many times over.
 */
const shared = new Map<string, SharedQuery>();

function parse<T>(schema: z.ZodType<T>, id: string, raw: unknown): WithId<T> | undefined {
  const result = schema.safeParse(raw);
  if (!result.success) {
    console.warn(`Invalid document ${id}`, result.error.issues);
    return undefined;
  }
  return { ...result.data, id };
}

/** Listens until the returned function is called. Documents that did not change keep their identity. */
function listen<T>(
  key: string,
  q: Query,
  schema: z.ZodType<T>,
  confirmed: boolean,
  onState: (state: QueryState<T>) => void,
): () => void {
  let unsubscribe = () => {};
  let retry: ReturnType<typeof setTimeout> | undefined;
  let delay = RETRY_MIN_MS;

  const start = () => {
    const documents = new Map<string, WithId<T> | undefined>();
    let state: QueryState<T> = initial;
    unsubscribe = onSnapshot(
      q,
      { includeMetadataChanges: confirmed },
      (snapshot) => {
        const { fromCache } = snapshot.metadata;
        if (!fromCache) delay = RETRY_MIN_MS;
        // The first snapshot reports every document as added. Pure metadata changes are left out.
        const changes = snapshot.docChanges();
        if (state.loaded && changes.length === 0 && state.fromCache === fromCache) return;
        for (const { type, doc } of changes) {
          if (type === 'removed') documents.delete(doc.id);
          else documents.set(doc.id, parse(schema, doc.id, doc.data()));
        }
        const data =
          state.loaded && changes.length === 0
            ? state.data
            : snapshot.docs.map((d) => documents.get(d.id)).filter((d): d is WithId<T> => d !== undefined);
        state = { data, loaded: true, fromCache };
        onState(state);
      },
      // After an error a listener delivers nothing more. This happens on first sign-in: the new
      // household is already cached, but the server does not know it yet and rejects the query.
      (error) => {
        console.warn(`Listener ${key} failed`, error);
        unsubscribe();
        retry = setTimeout(start, delay);
        delay = Math.min(delay * 2, RETRY_MAX_MS);
      },
    );
  };
  start();
  return () => {
    clearTimeout(retry);
    unsubscribe();
  };
}

/** The current state of a query. Stays the same object until something changes. */
export function queryState<T>(key: string): QueryState<T> {
  return (shared.get(key)?.state as QueryState<T> | undefined) ?? initial;
}

/** The first subscriber of a key starts the listener, the last one stops it. */
export function subscribeToQuery<T>(
  key: string,
  makeQuery: () => Query | null,
  schema: z.ZodType<T>,
  confirmed: boolean,
  onChange: () => void,
): () => void {
  let entry = shared.get(key);
  if (!entry) {
    const q = makeQuery();
    if (!q) return () => {};
    const created: SharedQuery = { state: initial, subscribers: new Set(), stop: () => {} };
    shared.set(key, created);
    created.stop = listen(key, q, schema, confirmed, (state) => {
      created.state = state;
      created.subscribers.forEach((notify) => notify());
    });
    entry = created;
  }
  const { subscribers, stop } = entry;
  subscribers.add(onChange);
  return () => {
    if (!subscribers.delete(onChange) || subscribers.size > 0) return;
    shared.delete(key);
    stop();
  };
}
