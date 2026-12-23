import { describe, expect, it } from 'vitest';
import { allSelected, firstNames, hiddenCount, pruned, shareOf, toggled, toggledAll } from '../../src/lib/selection';

describe('selection', () => {
  it('toggles an id', () => {
    expect(toggled(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggled(['a', 'b'], 'a')).toEqual(['b']);
  });

  it('drops what was deleted, and otherwise stays the same array', () => {
    const selected = ['a', 'b'];
    expect(pruned(selected, new Set(['a', 'b', 'c']))).toBe(selected);
    expect(pruned(selected, new Set(['b']))).toEqual(['b']);
  });

  it('selects only what is visible and keeps what a search hides', () => {
    expect(toggledAll(['x'], ['a', 'b'])).toEqual(['x', 'a', 'b']);
    expect(toggledAll(['x', 'a', 'b'], ['a', 'b'])).toEqual(['x']);
    expect(hiddenCount(['x', 'a'], ['a', 'b'])).toBe(1);
    expect(allSelected([], [])).toBe(false);
  });

  it('tells all, some and none apart', () => {
    const even = (n: number) => n % 2 === 0;
    expect([shareOf([2, 4], even), shareOf([1, 2], even), shareOf([1], even)]).toEqual(['all', 'some', 'none']);
  });

  it('shortens long lists of names, but not by a single one', () => {
    expect(firstNames(['a', 'b', 'c'], 2)).toEqual({ shown: ['a', 'b', 'c'], more: 0 });
    expect(firstNames(['a', 'b', 'c', 'd'], 2)).toEqual({ shown: ['a', 'b'], more: 2 });
  });
});
