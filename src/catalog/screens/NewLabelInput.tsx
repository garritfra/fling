import { useEffect, useState } from 'react';
import { Keyboard } from 'react-native';
import type { Label, WithId } from '../../../schema';
import { useI18n } from '../../i18n';
import { normalizeName } from '../../lib/catalog';
import { Input } from '../../ui/components';
import { createLabel } from '../api';

/** Asks for the name of a new label. An existing label with this name is used instead of creating it twice. */
export function NewLabelInput({
  householdId,
  labels,
  onLabel,
  onClose,
}: {
  householdId: string;
  labels: WithId<Label>[];
  onLabel: (labelId: string) => void;
  /** Done, or left without typing anything. */
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [text, setText] = useState('');
  const untouched = !text.trim();

  // Android hides the keyboard without the field losing focus, so leaving the field is not enough to notice.
  useEffect(() => {
    if (!untouched) return;
    const subscription = Keyboard.addListener('keyboardDidHide', onClose);
    return () => subscription.remove();
  }, [untouched, onClose]);

  function submit() {
    onClose();
    if (untouched) return;
    const existing = labels.find((label) => normalizeName(label.name) === normalizeName(text));
    onLabel(existing?.id ?? createLabel(householdId, text));
  }

  return (
    <Input
      value={text}
      onChangeText={setText}
      autoFocus
      placeholder={t('labels.new')}
      accessibilityLabel={t('labels.new')}
      returnKeyType="done"
      onSubmitEditing={submit}
      onBlur={() => untouched && onClose()}
    />
  );
}
