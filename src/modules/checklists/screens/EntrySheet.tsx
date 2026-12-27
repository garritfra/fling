import { Keyboard, Text, View } from 'react-native';
import type { ChecklistItem, WithId } from '../../../../schema';
import { useI18n } from '../../../i18n';
import { Button, CommitInput } from '../../../ui/components';
import { ActionRows, Sheet } from '../../../ui/sheets';
import { createStyles, spacing } from '../../../ui/theme';
import { NoteInput } from '../../shopping/screens/NoteInput';
import { setChecklistItemNote, setChecklistItemText } from '../api';
import { entryText } from '../entries';

/** An entry of a list: its text and note, who added it, removing it. Changes apply immediately. Guests only change their own. */
export function EntrySheet({
  householdId,
  entry,
  author,
  mayChange,
  onCheck,
  onRemove,
  onClose,
}: {
  householdId: string;
  entry: WithId<ChecklistItem>;
  /** The name of who added it. */
  author?: string;
  mayChange: boolean;
  onCheck: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const then = (action: () => void) => () => {
    onClose();
    action();
  };
  return (
    <Sheet
      title={t('lists.entry')}
      onClose={onClose}
      footer={<Button title={t(entry.checkedAt ? 'shopping.uncheck' : 'shopping.check')} onPress={then(onCheck)} />}
    >
      <View style={styles.content}>
        {/* Wraps like in the list, but stays one paragraph: Enter is done. */}
        {mayChange ? (
          <>
            <CommitInput
              value={entry.text}
              onCommit={(text) => setChecklistItemText(householdId, entry.id, entryText(text))}
              multiline
              accessibilityLabel={t('lists.entry')}
              returnKeyType="done"
              submitBehavior="submit"
              onSubmitEditing={() => Keyboard.dismiss()}
            />
            <NoteInput value={entry.note} onChange={(note) => setChecklistItemNote(householdId, entry.id, note)} />
          </>
        ) : (
          <>
            <Text style={styles.text}>{entry.text}</Text>
            {entry.note && <Text style={styles.note}>{entry.note}</Text>}
          </>
        )}
        <Text style={styles.origin}>{t('shopping.addedBy', { name: author ?? t('shopping.unknownPerson') })}</Text>
      </View>
      {mayChange && (
        <ActionRows
          actions={[{ title: t('shopping.deleteEntry'), icon: 'trash-outline', danger: true, onPress: then(onRemove) }]}
        />
      )}
    </Sheet>
  );
}

const useStyles = createStyles((colors) => ({
  content: { gap: spacing.s, marginBottom: spacing.s },
  text: { fontSize: 17, lineHeight: 24, color: colors.text },
  note: { fontSize: 15, lineHeight: 21, color: colors.muted },
  origin: { fontSize: 13, color: colors.muted },
}));
