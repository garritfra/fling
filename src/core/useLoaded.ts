import { useEffect, useState } from 'react';

/** What `load` returns for `id`, `null` until then. `load` must be the same function on every render. */
export function useLoaded<T>(load: (id: string) => Promise<T>, id: string): { loaded: T | null; retry: () => void } {
  const [loaded, setLoaded] = useState<T | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void load(id).then((result) => active && setLoaded(result));
    return () => {
      active = false;
    };
  }, [load, id, attempt]);

  return {
    loaded,
    retry: () => {
      setLoaded(null);
      setAttempt((count) => count + 1);
    },
  };
}
