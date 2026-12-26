import { Text } from 'react-native';
import { useI18n } from '../../../i18n';
import { Sheet } from '../../../ui/sheets';
import { createStyles, spacing } from '../../../ui/theme';
import { dishOn, moveEntry, type PlanChange } from '../changes';
import { daysFrom } from '../dates';
import type { PlanState } from '../suggest';
import { entryName, movedText } from '../texts';
import { PICK_DAYS, planWindow } from '../view';
import { AddDishSheet } from './AddDishSheet';
import { DayGrid } from './DayGrid';
import { DaySheet } from './DaySheet';
import { DishSheet } from './DishSheet';

export type Open =
  | { sheet: 'day'; first: string; last: string }
  | { sheet: 'dish'; entryId: string }
  /** `replace`: the entry that gets the chosen dish instead of a new one. `from`: the sheet it is a further step of. */
  | { sheet: 'add'; date: string; replace?: string; from?: Open }
  | { sheet: 'move'; entryId: string; from: Open }
  | { sheet: 'until' };

/** The sheet that is open, if any. */
export function PlanSheets({
  state,
  open,
  setOpen,
  days,
  onUntil,
  newId,
  act,
}: {
  state: PlanState;
  open: Open | null;
  setOpen: (open: Open | null) => void;
  /** How many days the plan shows. */
  days: number;
  onUntil: (date: string) => void;
  newId: () => string;
  act: (changes: PlanChange[], message?: string) => void;
}) {
  const { t, language } = useI18n();
  const styles = useStyles();
  const close = () => setOpen(null);
  // Gone, e.g. removed on another device: nothing is left to show.
  const entry =
    open && 'entryId' in open ? state.entries.find((candidate) => candidate.id === open.entryId) : undefined;

  if (open?.sheet === 'day') {
    return (
      <DaySheet
        state={state}
        first={open.first}
        last={open.last}
        newId={newId}
        act={act}
        onAdd={(date) => setOpen({ sheet: 'add', date, from: open })}
        onClose={close}
      />
    );
  }
  if (open?.sheet === 'dish' && entry) {
    return (
      <DishSheet
        state={state}
        entry={entry}
        language={language}
        newId={newId}
        act={act}
        onSearch={() =>
          setOpen({
            sheet: 'add',
            date: entry.date,
            replace: entry.id,
            from: open,
          })
        }
        onMove={() => setOpen({ sheet: 'move', entryId: entry.id, from: open })}
        onClose={close}
      />
    );
  }
  if (open?.sheet === 'move' && entry) {
    const name = entryName(state, entry, language);
    const choices = daysFrom(state.today, PICK_DAYS);
    return (
      <Sheet title={t('dishSheet.moveTitle', { name })} onBack={() => setOpen(open.from)} onClose={close}>
        <DayGrid
          first={state.today}
          selected={entry.date}
          marked={new Set(choices.filter((date) => date !== entry.date && dishOn(state, date)))}
          disabled={(date) => state.days.get(date)?.noMeal === true}
          language={language}
          onPick={(date) => {
            close();
            act(moveEntry(state, entry, date), movedText(state, entry, date, language));
          }}
        />
        <Text style={styles.hint}>{t('dishSheet.moveText')}</Text>
      </Sheet>
    );
  }
  if (open?.sheet === 'add') {
    const { from } = open;
    return (
      <AddDishSheet
        state={state}
        date={open.date}
        replace={state.entries.find((candidate) => candidate.id === open.replace)}
        newId={newId}
        act={act}
        onBack={from ? () => setOpen(from) : undefined}
        onClose={close}
      />
    );
  }
  if (open?.sheet === 'until') {
    const window = planWindow(state.today, days);
    return (
      <Sheet title={t('plan.untilTitle')} onClose={close}>
        <DayGrid
          first={state.today}
          selected={window[window.length - 1]}
          from={state.today}
          language={language}
          onPick={(date) => {
            onUntil(date);
            close();
          }}
        />
        <Text style={styles.hint}>{t('plan.untilText')}</Text>
      </Sheet>
    );
  }
  return null;
}

const useStyles = createStyles((colors) => ({
  hint: { fontSize: 13, color: colors.muted, marginTop: spacing.m },
}));
