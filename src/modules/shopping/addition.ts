import type { ShoppingItem } from '../../../schema';
import { sumAmounts } from './grouping';

type Amount = Pick<ShoppingItem, 'amount' | 'unit'>;

/** What adding to the shopping list has changed, to say so below the input. */
export type Addition =
  /** The household did not have the item yet. Often a typing mistake. */
  | { type: 'newItem' }
  | { type: 'added' }
  /** Already on the list, and still with the same amount. */
  | { type: 'alreadyThere' }
  /** Already on the list, now with a larger amount. */
  | { type: 'total'; totals: ReturnType<typeof sumAmounts> };

/** `open` are the open entries of the item from before. */
export function describeAddition(isNewItem: boolean, open: Amount[], added: Amount): Addition {
  if (isNewItem) return { type: 'newItem' };
  if (open.length === 0) return { type: 'added' };
  return added.amount === undefined ? { type: 'alreadyThere' } : { type: 'total', totals: sumAmounts([...open, added]) };
}
