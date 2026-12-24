import { useCallback, useLayoutEffect, useRef } from 'react';

/**
 * An event handler that keeps its identity but always runs with the current values. For memoized
 * components: they do not render again just because the data the handler needs has changed.
 */
export function useHandler<Args extends unknown[]>(handler: (...args: Args) => void): (...args: Args) => void {
  const latest = useRef(handler);
  useLayoutEffect(() => {
    latest.current = handler;
  });
  return useCallback((...args: Args) => latest.current(...args), []);
}
