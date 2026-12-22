import { useState } from 'react';

/**
 * Keeps the last value that existed. For screens whose document was just deleted or moved: they
 * should not jump to "not found" while still animating out.
 */
export function useLast<T>(value: T | undefined): T | undefined {
  const [last, setLast] = useState(value);
  // Derived state: update while rendering instead of in an effect.
  if (value !== undefined && value !== last) setLast(value);
  return value ?? last;
}
