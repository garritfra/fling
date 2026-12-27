import { Keyboard } from 'react-native';
import { useI18n } from '../../../i18n';
import { CommitInput } from '../../../ui/components';

/** The note of an entry in its sheet. Wraps like on the list, but stays one paragraph: Enter is done. */
export function NoteInput({ value = '', onChange }: { value?: string; onChange: (note: string) => void }) {
  const { t } = useI18n();
  return (
    <CommitInput
      value={value}
      onCommit={(text) => onChange(text.replace(/\s+/g, ' '))}
      allowEmpty
      multiline
      placeholder={t('shopping.addNote')}
      accessibilityLabel={t('shopping.note')}
      returnKeyType="done"
      submitBehavior="submit"
      onSubmitEditing={() => Keyboard.dismiss()}
    />
  );
}
