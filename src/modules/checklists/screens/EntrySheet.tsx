import { useState } from 'react';
import { Keyboard, Text, View } from 'react-native';
import type { ChecklistItem, WithId } from '../../../../schema';
import { useToday } from '../../../core/useToday';
import { useI18n } from '../../../i18n';
import { relativeDay } from '../../../lib/days';
import { Button, CommitInput } from '../../../ui/components';
import { ActionRows, SheetFrame, SheetPage } from '../../../ui/sheets';
import { createStyles, spacing } from '../../../ui/theme';
import { setChecklistItemDue, setChecklistItemText } from '../api';
import { entryText } from '../entries';
import { DuePage } from './DuePage';

/** An entry of a list: its text, its due date, who added it, removing it. Changes apply immediately. Guests only change their own. */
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
  const { t, language } = useI18n();
  const styles = useStyles();
  const today = useToday();
  const [choosingDue, setChoosingDue] = useState(false);
  const back = choosingDue ? () => setChoosingDue(false) : undefined;
  const day = entry.dueOn && relativeDay(entry.dueOn, today, language);
  const then = (action: () => void) => () => {
    onClose();
    action();
  };
  return (
    <SheetFrame onBack={back} onClose={onClose}>
      {choosingDue ? (
        <DuePage
          value={entry.dueOn}
          onChange={(dueOn) => {
            setChecklistItemDue(householdId, entry.id, dueOn);
            setChoosingDue(false);
          }}
          onBack={back}
          onClose={onClose}
        />
      ) : (
        <SheetPage
          title={t('lists.entry')}
          onClose={onClose}
          footer={<Button title={t(entry.checkedAt ? 'shopping.uncheck' : 'shopping.check')} onPress={then(onCheck)} />}
        >
          <View style={styles.content}>
            {/* Wraps like in the list, but stays one paragraph: Enter is done. */}
            {mayChange ? (
              <CommitInput
                value={entry.text}
                onCommit={(text) => setChecklistItemText(householdId, entry.id, entryText(text))}
                multiline
                accessibilityLabel={t('lists.entry')}
                returnKeyType="done"
                submitBehavior="submit"
                onSubmitEditing={() => Keyboard.dismiss()}
              />
            ) : (
              <Text style={styles.text}>{entry.text}</Text>
            )}
            {!mayChange && day && <Text style={styles.origin}>{t('due.on', { day })}</Text>}
            <Text style={styles.origin}>{t('shopping.addedBy', { name: author ?? t('shopping.unknownPerson') })}</Text>
          </View>
          {mayChange && (
            <ActionRows
              actions={[
                {
                  title: t('due.title'),
                  detail: day ?? t('due.none'),
                  icon: 'calendar-outline',
                  chevron: true,
                  onPress: () => setChoosingDue(true),
                },
                { title: t('shopping.deleteEntry'), icon: 'trash-outline', danger: true, onPress: then(onRemove) },
              ]}
            />
          )}
        </SheetPage>
      )}
    </SheetFrame>
  );
}

const useStyles = createStyles((colors) => ({
  content: { gap: spacing.s, marginBottom: spacing.s },
  text: { fontSize: 17, lineHeight: 24, color: colors.text },
  origin: { fontSize: 13, color: colors.muted },
}));
