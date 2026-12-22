import { onSnapshot, type Query } from '@react-native-firebase/firestore';
import { useEffect, useState } from 'react';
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

function parse<T>(schema: z.ZodType<T>, id: string, raw: unknown): WithId<T> | undefined {
  const result = schema.safeParse(raw);
  if (!result.success) {
    console.warn(`Invalid document ${id}`, result.error.issues);
    return undefined;
  }
  return { ...result.data, id };
}

/**
 * Realtime listener on a query. `key` must change when the query changes (query objects are new on
 * every render). `makeQuery` may return `null` (nothing to load yet).
 * Invalid documents are skipped and logged.
 */
export function useQuery<T>(key: string, makeQuery: () => Query | null, schema: z.ZodType<T>): QueryState<T> {
  const [state, setState] = useState<{ key: string } & QueryState<T>>({ key, ...initial });

  useEffect(() => {
    const q = makeQuery();
    if (!q) return;
    let unsubscribe = () => {};
    let retry: ReturnType<typeof setTimeout> | undefined;
    let delay = RETRY_MIN_MS;

    const subscribe = () => {
      unsubscribe = onSnapshot(
        q,
        { includeMetadataChanges: true },
        (snapshot) => {
          if (!snapshot.metadata.fromCache) delay = RETRY_MIN_MS;
          const data = snapshot.docs
            .map((d) => parse(schema, d.id, d.data()))
            .filter((d): d is WithId<T> => d !== undefined);
          setState({ key, data, loaded: true, fromCache: snapshot.metadata.fromCache });
        },
        // After an error a listener delivers nothing more. This happens on first sign-in: the new
        // household is already cached, but the server does not know it yet and rejects the query.
        (error) => {
          console.warn(`Listener ${key} failed`, error);
          unsubscribe();
          retry = setTimeout(subscribe, delay);
          delay = Math.min(delay * 2, RETRY_MAX_MS);
        },
      );
    };
    subscribe();
    return () => {
      clearTimeout(retry);
      unsubscribe();
    };
    // makeQuery and schema are covered by key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Never show results of an earlier query (different key).
  return state.key === key ? state : initial;
}
