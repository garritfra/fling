import { afterEach, describe, expect, it, vi } from 'vitest';
import { confirm, confirmDiscard, notify } from '../../src/ui/confirm';

const { alert } = vi.hoisted(() => ({ alert: vi.fn() }));
vi.mock('../../src/ui/messages', () => ({ Alert: { alert } }));

afterEach(() => alert.mockClear());

describe('questions and messages', () => {
  // Android ignores the back button and a tap outside unless the alert says otherwise.
  it.each([
    ['confirm', () => confirm({ title: 'Delete?', action: 'Delete', onConfirm: () => {} })],
    ['confirmDiscard', () => confirmDiscard(() => {})],
    ['notify', () => notify('Failed')],
  ])('%s can be dismissed', (_, show) => {
    show();
    expect(alert.mock.lastCall![3]).toEqual({ cancelable: true });
  });

  it('puts a third way after cancelling and confirming', () => {
    const save = vi.fn();
    confirm({
      title: 'Save changes?',
      cancel: 'Keep editing',
      action: 'Discard',
      onConfirm: () => {},
      alternative: { action: 'Save', onPress: save },
    });
    const buttons = alert.mock.lastCall![2];
    expect(buttons.map((button: { text: string }) => button.text)).toEqual(['Keep editing', 'Discard', 'Save']);
    buttons[2].onPress();
    expect(save).toHaveBeenCalledOnce();
  });
});
