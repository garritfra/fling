import { Alert } from 'react-native';
import { t } from '../i18n';
import { firstNames } from '../lib/selection';

/** Asks before something with consequences. The button says what happens, never just "OK". */
export function confirm({
  title,
  text,
  action,
  destructive = true,
  onConfirm,
}: {
  title: string;
  text?: string;
  action: string;
  destructive?: boolean;
  onConfirm: () => void;
}): void {
  Alert.alert(
    title,
    text,
    [
      { text: t('common.cancel'), style: 'cancel' },
      { text: action, style: destructive ? 'destructive' : 'default', onPress: onConfirm },
    ],
    { cancelable: true },
  );
}

/** Names what a selection contains, also what a search currently hides: "Milk, Bread and 3 more". */
export function nameList(names: readonly string[]): string {
  const { shown, more } = firstNames(names);
  return more > 0 ? `${shown.join(', ')} ${t('common.moreNames', { count: more })}` : shown.join(', ');
}
