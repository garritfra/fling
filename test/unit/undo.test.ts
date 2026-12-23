import { afterEach, describe, expect, it, vi } from 'vitest';
import { combineUndo, currentUndo, dismissUndo, offerUndo, performUndo } from '../../src/lib/undo';

afterEach(() => dismissUndo());

describe('undo', () => {
  it('runs once, a second tap does nothing', () => {
    const undo = vi.fn();
    offerUndo('deleted', undo);
    const { id } = currentUndo()!;
    performUndo(id);
    performUndo(id);
    expect(undo).toHaveBeenCalledTimes(1);
    expect(currentUndo()).toBeNull();
  });

  it('replaces the previous offer, whose timer and button no longer do anything', () => {
    const first = vi.fn();
    offerUndo('first', first);
    const { id } = currentUndo()!;
    offerUndo('second', vi.fn());
    dismissUndo(id);
    performUndo(id);
    expect(first).not.toHaveBeenCalled();
    expect(currentUndo()?.message).toBe('second');
  });

  it('combines several into one', () => {
    const order: string[] = [];
    combineUndo(() => order.push('a'), () => order.push('b'))();
    expect(order).toEqual(['a', 'b']);
  });
});
