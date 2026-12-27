import { useState } from 'react';
import { Keyboard, Text, View } from 'react-native';
import type { Checklist, ChecklistItem, WithId } from '../../../../schema';
import { useToday } from '../../../core/useToday';
import { useI18n } from '../../../i18n';
import { relativeDay } from '../../../lib/days';
import { Button, CommitInput } from '../../../ui/components';
import { ActionRows, SheetFrame, SheetPage } from '../../../ui/sheets';
import { createStyles, spacing } from '../../../ui/theme';
import { NoteInput } from '../../shopping/screens/NoteInput';
import { setChecklistItemDue, setChecklistItemNote, setChecklistItemText } from '../api';
import { entryText } from '../entries';
import { DuePage } from './DuePage';
import { MovePage } from './MoveSheet';

type Step = 'entry' | 'due' | 'move' | 'newList';

/** Where the back button leads. */
const PREVIOUS: Record<Step, Step> = { entry: 'entry', due: 'entry', move: 'entry', newList: 'move' };

/** An entry of a list: its text, note and due date, who added it, moving and removing it. Changes apply immediately. Guests only change their own. */
export function EntrySheet({
  householdId,
  checklist,
  entry,
  author,
  mayChange,
  mayMove,
  onCheck,
  onRemove,
  onClose,
}: {
  householdId: string;
  checklist: WithId<Checklist>;
  entry: WithId<ChecklistItem>;
  /** The name of who added it. */
  author?: string;
  mayChange: boolean;
  /** To another list. */
  mayMove: boolean;
  onCheck: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const { t, language } = useI18n();
  const today = useToday();
  const [step, setStep] = useState<Step>('entry');
  const back = step === 'entry' ? undefined : () => setStep(PREVIOUS[step]);
  const day = entry.dueOn && relativeDay(entry.dueOn, today, language);
  const then = (action: () => void) => () => {
    onClose();
    action();
  };
  return (
    <SheetFrame onBack={back} onClose={onClose}>
      {step === 'due' ? (
        <DuePage
          value={entry.dueOn}
          onChange={(dueOn) => {
            setChecklistItemDue(householdId, entry.id, dueOn);
            setStep('entry');
          }}
          onBack={back}
          onClose={onClose}
        />
      ) : step !== 'entry' ? (
        <MovePage
          source={{ type: 'checklist', checklist, entries: [entry] }}
          creating={step === 'newList'}
          onCreate={() => setStep('newList')}
          onBack={back}
          onMoved={onClose}
          onClose={onClose}
        />
      ) : (
        <SheetPage
          title={t('lists.entry')}
          onClose={onClose}
          footer={<Button title={t(entry.checkedAt ? 'shopping.uncheck' : 'shopping.check')} onPress={then(onCheck)} />}
        >
          <EntryDetails householdId={householdId} entry={entry} author={author} day={day} mayChange={mayChange} />
          <ActionRows
            actions={[
              ...(mayChange
                ? [
                    {
                      title: t('due.title'),
                      detail: day ?? t('due.none'),
                      icon: 'calendar-outline' as const,
                      chevron: true,
                      onPress: () => setStep('due'),
                    },
                  ]
                : []),
              ...(mayMove
                ? [
                    {
                      title: t('move.toList'),
                      icon: 'arrow-forward-circle-outline' as const,
                      chevron: true,
                      onPress: () => setStep('move'),
                    },
                  ]
                : []),
              ...(mayChange
                ? [{ title: t('shopping.deleteEntry'), icon: 'trash-outline' as const, danger: true, onPress: then(onRemove) }]
                : []),
            ]}
          />
        </SheetPage>
      )}
    </SheetFrame>
  );
}

/** The text, the note and who added it. The due date is only here for those who cannot change it. */
function EntryDetails({
  householdId,
  entry,
  author,
  day,
  mayChange,
}: {
  householdId: string;
  entry: WithId<ChecklistItem>;
  author?: string;
  day?: string;
  mayChange: boolean;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  return (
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
          {day && <Text style={styles.origin}>{t('due.on', { day })}</Text>}
        </>
      )}
      <Text style={styles.origin}>{t('shopping.addedBy', { name: author ?? t('shopping.unknownPerson') })}</Text>
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  content: { gap: spacing.s, marginBottom: spacing.s },
  text: { fontSize: 17, lineHeight: 24, color: colors.text },
  note: { fontSize: 15, lineHeight: 21, color: colors.muted },
  origin: { fontSize: 13, color: colors.muted },
}));
