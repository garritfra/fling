import { t } from '../i18n';
import { firstNames } from '../lib/selection';
import { Alert } from './messages';

/**
 * Asks before something with consequences. The button says what happens, never just "OK". Android's back button and a
 * tap outside mean the same as the button that cancels.
 */
export function confirm({
  title,
  text,
  action,
  destructive = true,
  cancel = t('common.cancel'),
  alternative,
  onConfirm,
}: {
  title: string;
  text?: string;
  action: string;
  destructive?: boolean;
  /** Instead of "Cancel". */
  cancel?: string;
  /** A third way, e.g. to save instead of discarding. */
  alternative?: { action: string; onPress: () => void };
  onConfirm: () => void;
}): void {
  Alert.alert(
    title,
    text,
    [
      { text: cancel, style: 'cancel' },
      { text: action, style: destructive ? 'destructive' : 'default', onPress: onConfirm },
      ...(alternative ? [{ text: alternative.action, onPress: alternative.onPress }] : []),
    ],
    { cancelable: true },
  );
}

/** Asks before input that was not saved is lost. */
export function confirmDiscard(onDiscard: () => void): void {
  confirm({
    title: t('common.discardTitle'),
    action: t('common.discard'),
    cancel: t('common.keepEditing'),
    onConfirm: onDiscard,
  });
}

/** Says something that must not be missed. There is nothing to decide, so any way of closing it is fine. */
export function notify(title: string, text?: string): void {
  Alert.alert(title, text, undefined, { cancelable: true });
}

/** Names what a selection contains, also what a search currently hides: "Milk, Bread and 3 more". */
export function nameList(names: readonly string[]): string {
  const { shown, more } = firstNames(names);
  return more > 0 ? `${shown.join(', ')} ${t('common.moreNames', { count: more })}` : shown.join(', ');
}
