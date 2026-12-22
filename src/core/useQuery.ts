import type { Query } from '@react-native-firebase/firestore';
import { useCallback, useSyncExternalStore } from 'react';
import type { z } from 'zod';
import { queryState, subscribeToQuery, type QueryState } from './sharedQuery';

/**
 * Realtime data of a query. All components with the same `key` share one listener, so what is
 * already loaded is there on the first render. `key` must change when the query changes (query
 * objects are new on every render). `makeQuery` may return `null` (nothing to load yet).
 * Invalid documents are skipped and logged.
 *
 * `fromCache` is only reliable with `confirmed`: then the state also updates when the server confirms
 * data that did not change. This costs a second snapshot for every write, so only use it if needed.
 */
export function useQuery<T>(
  key: string,
  makeQuery: () => Query | null,
  schema: z.ZodType<T>,
  confirmed = false,
): QueryState<T> {
  const sharedKey = confirmed ? `${key}:confirmed` : key;
  const subscribe = useCallback(
    (onChange: () => void) => subscribeToQuery(sharedKey, makeQuery, schema, confirmed, onChange),
    // makeQuery, schema and confirmed are covered by the key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sharedKey],
  );
  return useSyncExternalStore(subscribe, () => queryState<T>(sharedKey));
}
