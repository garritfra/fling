import { Keyboard, Text, View } from 'react-native';
import type { ChecklistItem, WithId } from '../../../../schema';
import { useReadySession } from '../../../core/session';
import { useI18n } from '../../../i18n';
import { Button, CommitInput } from '../../../ui/components';
import { ActionRows, Sheet } from '../../../ui/sheets';
import { createStyles, spacing } from '../../../ui/theme';
import { setChecklistItemText } from '../api';
import { entryText } from '../entries';

/** An entry of a list: its text, who added it, removing it. Changes apply immediately. */
export function EntrySheet({
  householdId,
  entry,
  onCheck,
  onRemove,
  onClose,
}: {
  householdId: string;
  entry: WithId<ChecklistItem>;
  onCheck: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const { people } = useReadySession();
  const name = people.find((person) => person.id === entry.createdBy)?.displayName ?? t('shopping.unknownPerson');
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
        <CommitInput
          value={entry.text}
          onCommit={(text) => setChecklistItemText(householdId, entry.id, entryText(text))}
          multiline
          accessibilityLabel={t('lists.entry')}
          returnKeyType="done"
          submitBehavior="submit"
          onSubmitEditing={() => Keyboard.dismiss()}
        />
        <Text style={styles.origin}>{t('shopping.addedBy', { name })}</Text>
      </View>
      <ActionRows
        actions={[{ title: t('shopping.deleteEntry'), icon: 'trash-outline', danger: true, onPress: then(onRemove) }]}
      />
    </Sheet>
  );
}

const useStyles = createStyles((colors) => ({
  content: { gap: spacing.s, marginBottom: spacing.s },
  origin: { fontSize: 13, color: colors.muted },
}));
