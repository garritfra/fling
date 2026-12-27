import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useIngredients } from '../../../catalog/api';
import { useReadySession } from '../../../core/session';
import { useI18n } from '../../../i18n';
import { offerUndo } from '../../../lib/undo';
import { Card, SwitchRow } from '../../../ui/components';
import { NamePage, SheetFrame, SheetPage } from '../../../ui/sheets';
import { createStyles, spacing } from '../../../ui/theme';
import { createChecklist } from '../api';
import { movedLines, moveEntries, type Movable } from '../moving';
import { HouseholdLists } from './ListsSheet';

/** Moves the selected entries of a list to another one. */
export function MoveSheet({ source, onMoved, onClose }: { source: Movable; onMoved: () => void; onClose: () => void }) {
  const [creating, setCreating] = useState(false);
  const back = creating ? () => setCreating(false) : undefined;
  return (
    <SheetFrame onBack={back} onClose={onClose}>
      <MovePage
        source={source}
        creating={creating}
        onCreate={() => setCreating(true)}
        onBack={back}
        onMoved={onMoved}
        onClose={onClose}
      />
    </SheetFrame>
  );
}

/**
 * Where to move entries, as a step of their sheet or in a `MoveSheet`. Choosing a list moves them right away. `creating`
 * is a further step, the name of a new list.
 */
export function MovePage({
  source,
  creating,
  docked,
  onCreate,
  onBack,
  onMoved,
  onClose,
}: {
  source: Movable;
  creating: boolean;
  docked?: boolean;
  onCreate: () => void;
  onBack?: () => void;
  /** The entries are on the other list now. */
  onMoved: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const { household, me } = useReadySession();
  const ingredients = useIngredients(household.id);
  // Off every time: what is on two lists is easily bought twice.
  const [keep, setKeep] = useState(false);

  const shopping = source.type === 'shopping';
  const fromId = shopping ? null : source.checklist.id;
  const fromName = shopping ? t('shopping.title') : source.checklist.name;
  const count = useMemo(() => movedLines(source, ingredients.data).length, [source, ingredients.data]);

  function move(to: string | null, list: string) {
    const undo = moveEntries({ householdId: household.id, source, to, keep, ingredients: ingredients.data, personId: me.id });
    onMoved();
    const message = keep
      ? t(shopping ? 'copy.itemsDone' : 'copy.entriesDone', { count, list })
      : t(shopping ? 'move.itemsDone' : 'move.entriesDone', { count, list });
    offerUndo(message, undo);
  }

  if (creating) {
    return (
      <NamePage
        title={t('lists.new')}
        value=""
        docked={docked}
        onSave={(name) => move(createChecklist(household.id, name), name)}
        onBack={onBack}
        onClose={onClose}
      />
    );
  }
  const title = keep
    ? t(shopping ? 'copy.items' : 'copy.entries', { count })
    : t(shopping ? 'move.items' : 'move.entries', { count });
  return (
    <SheetPage title={title} docked={docked} onBack={onBack} onClose={onClose}>
      <View style={styles.cards}>
        <Card>
          <SwitchRow
            title={t('move.keep', { name: fromName })}
            detail={t('move.keepDetail')}
            icon="copy-outline"
            value={keep}
            onChange={setKeep}
          />
        </Card>
        {/* Without the catalog, items would have no name, or be created a second time. */}
        <HouseholdLists currentId={fromId} choosing disabled={!ingredients.loaded} onOpen={move} onCreate={onCreate} />
      </View>
    </SheetPage>
  );
}

const useStyles = createStyles(() => ({ cards: { gap: spacing.m } }));
