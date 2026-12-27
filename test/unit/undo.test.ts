import { afterEach, describe, expect, it, vi } from 'vitest';
import { combineUndo, currentUndo, dismissUndo, offerUndo, offerUndoTogether, performUndo } from '../../src/lib/undo';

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

  describe('one by one', () => {
    const message = (count: number) => `${count} done`;

    it('counts and takes back everything, the latest first', () => {
      const order: string[] = [];
      offerUndoTogether('done', message, () => order.push('a'));
      offerUndoTogether('done', message, () => order.push('b'));
      offerUndoTogether('done', message, () => order.push('c'));
      expect(currentUndo()?.message).toBe('3 done');
      performUndo(currentUndo()!.id);
      expect(order).toEqual(['c', 'b', 'a']);
    });

    it('is a new offer every time, so that its time starts again', () => {
      offerUndoTogether('done', message, vi.fn());
      const { id } = currentUndo()!;
      offerUndoTogether('done', message, vi.fn());
      dismissUndo(id);
      expect(currentUndo()?.message).toBe('2 done');
    });

    it('starts over after something else, or once the offer is gone', () => {
      const first = vi.fn();
      offerUndoTogether('done', message, first);
      offerUndoTogether('open', message, vi.fn());
      expect(currentUndo()?.message).toBe('1 done');
      offerUndo('deleted', vi.fn());
      offerUndoTogether('open', message, vi.fn());
      expect(currentUndo()?.message).toBe('1 done');
      dismissUndo();
      offerUndoTogether('open', message, vi.fn());
      expect(currentUndo()?.message).toBe('1 done');
      performUndo(currentUndo()!.id);
      expect(first).not.toHaveBeenCalled();
    });
  });
});
