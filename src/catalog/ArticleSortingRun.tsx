import Ionicons from '@expo/vector-icons/Ionicons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useInstant } from '../core/useInstant';
import { useI18n } from '../i18n';
import { isOther, labelsInDefaultOrder, placement } from '../lib/lists';
import { Button } from '../ui/components';
import { SheetFrame, SheetPage } from '../ui/sheets';
import { createStyles, spacing, useColors } from '../ui/theme';
import { setFitsNoLabel, setIngredientLabel, useIngredients, useLabels, useLists } from './api';
import { NewLabelInput } from './NewLabelInput';

/** Nobody has read the name of the next item this soon. A tap is then the second half of a double tap. */
const DOUBLE_TAP_MS = 300;

/** The answer that no label fits. */
const OTHER = Symbol('other');
type Answer = string | typeof OTHER;

/**
 * Sorting run: asks for the label of the given items, one after another. One tap on a label, or on "Other",
 * is enough and leads to the next item. The back button takes back the last answer. After the last item,
 * it says what has been done.
 */
export function ArticleSortingRun({
  householdId,
  ingredientIds,
  onClose,
}: {
  householdId: string;
  ingredientIds: string[];
  onClose: () => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const ingredients = useIngredients(householdId);
  const labels = useLabels(householdId);
  const lists = useLists(householdId);
  const existing = useMemo(() => new Set(labels.data.map((label) => label.id)), [labels.data]);
  const ordered = useMemo(() => labelsInDefaultOrder(labels.data, lists.data), [labels.data, lists.data]);

  // The order is fixed at the start, otherwise sorted items would drop out in the middle of the run.
  const [queue] = useState(ingredientIds);
  /** Position in the queue, after the last item its length. */
  const [index, setIndex] = useState(0);
  /** Answers given in this run, per position in the queue. */
  const [given, setGiven] = useState<Record<number, Answer[]>>({});
  /** The current item gets several labels, so a tap does not lead to the next one. */
  const [several, setSeveral] = useState(false);
  const [creating, setCreating] = useState(false);
  const stopCreating = useCallback(() => setCreating(false), []);
  /** The item has only just appeared, taps do not count yet. */
  const [settling, setSettling] = useState(false);
  useEffect(() => {
    if (!settling) return;
    const timer = setTimeout(() => setSettling(false), DOUBLE_TAP_MS);
    return () => clearTimeout(timer);
  }, [settling, index]);

  const id = queue[index];
  const ingredient = ingredients.data.find((i) => i.id === id);
  const remaining = queue.length - index - 1;
  const finished = index >= queue.length;
  const sorted = queue.filter((_, position) => given[position]?.length).length;

  function goTo(next: number) {
    setSettling(true);
    setIndex(next);
    setSeveral(false);
    setCreating(false);
  }

  function store(position: number, answer: Answer, selected: boolean) {
    const item = ingredients.data.find((i) => i.id === queue[position]);
    if (!item) return;
    if (answer === OTHER) setFitsNoLabel(householdId, item, selected);
    else setIngredientLabel(householdId, item.id, answer, selected);
  }

  function choose(answer: Answer, selected: boolean) {
    store(index, answer, selected);
    const others = (given[index] ?? []).filter((other) => other !== answer);
    setGiven({ ...given, [index]: selected ? [...others, answer] : others });
    if (!several) goTo(index + 1);
  }

  function back() {
    const previous = index - 1;
    (given[previous] ?? []).forEach((answer) => store(previous, answer, false));
    setGiven({ ...given, [previous]: [] });
    goTo(previous);
  }

  const onBack = index > 0 ? back : undefined;

  if (finished) {
    // Somebody else may have sorted or deleted some of the skipped items in the meantime.
    const left = queue.filter((itemId, position) => {
      const item = ingredients.data.find((i) => i.id === itemId);
      return item && !given[position]?.length && placement(item, [], existing).type === 'unlabeled';
    }).length;
    // The second half of a double tap on the last label must not close this right away.
    const close = settling ? () => {} : onClose;
    return (
      // Android's back button leaves here. Only the arrow takes back the last answer.
      <SheetFrame onClose={onClose} onPressOutside={close}>
        <SheetPage
          title={t('items.sort')}
          onBack={onBack}
          onClose={onClose}
          footer={<Button title={t('common.done')} onPress={close} />}
        >
          <SortingResult sorted={sorted} left={left} />
        </SheetPage>
      </SheetFrame>
    );
  }

  const next = <Button title={remaining > 0 ? t('item.next', { count: remaining }) : t('common.done')} onPress={() => goTo(index + 1)} />;
  return (
    <SheetFrame onClose={onBack ?? onClose} onPressOutside={onClose}>
      <SheetPage
        title={t('items.sort')}
        subtitle={t('items.sortProgress', { position: index + 1, total: queue.length })}
        onBack={onBack}
        onClose={onClose}
        footer={
          several ? (
            next
          ) : (
            <View style={styles.footer}>
              <Button style={styles.half} variant="secondary" title={t('items.sortSeveral')} onPress={() => setSeveral(true)} />
              <Button style={styles.half} variant="secondary" title={t('items.sortLater')} onPress={() => goTo(index + 1)} />
            </View>
          )
        }
      >
        {/* Only answers count, not what is left for later. */}
        <View style={styles.track}>
          <View style={[styles.progress, { width: `${(sorted / queue.length) * 100}%` }]} />
        </View>
        <Text style={styles.name} accessibilityLiveRegion="polite">
          {ingredient?.name ?? t('item.gone')}
        </Text>
        <Text style={styles.hint}>{t(several ? 'items.sortSeveralHint' : 'items.sortHint')}</Text>
        {ingredient && (
          <View style={styles.labels}>
            {ordered.map((label) => (
              <LabelButton
                key={`${id}:${label.id}`}
                name={label.name}
                selected={ingredient.labelIds.includes(label.id)}
                disabled={settling}
                onPress={(selected) => choose(label.id, selected)}
              />
            ))}
            {/* Does not go together with other labels. */}
            {!several && (
              <LabelButton
                key={`${id}:other`}
                name={t('labels.other')}
                selected={isOther(ingredient, labels.data)}
                disabled={settling}
                onPress={(selected) => choose(OTHER, selected)}
              />
            )}
            {!creating && (
              <Pressable style={styles.label} accessibilityRole="button" onPress={() => setCreating(true)}>
                <Text style={styles.newLabel}>{`+ ${t('labels.new')}`}</Text>
              </Pressable>
            )}
          </View>
        )}
        {creating && (
          <NewLabelInput
            householdId={householdId}
            labels={ordered}
            onLabel={(labelId) => choose(labelId, true)}
            onClose={stopCreating}
          />
        )}
      </SheetPage>
    </SheetFrame>
  );
}

/** The end of the run: what is done, and what is still open. */
function SortingResult({ sorted, left }: { sorted: number; left: number }) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const some = sorted > 0 ? t('items.sortedSome', { sorted, count: left }) : t('items.sortedNone', { count: left });
  return (
    <View style={styles.result} accessibilityLiveRegion="polite">
      <Ionicons
        name={left === 0 ? 'checkmark-circle' : 'time-outline'}
        size={72}
        color={left === 0 ? colors.primary : colors.muted}
      />
      <Text style={[styles.name, styles.centered]}>{left === 0 ? t('items.sortedAll') : some}</Text>
      {(left > 0 || sorted > 0) && (
        <Text style={[styles.hint, styles.centered]}>
          {left > 0 ? t('items.sortedLeft', { count: left }) : t('items.sortedCount', { count: sorted })}
        </Text>
      )}
    </View>
  );
}

function LabelButton({
  name,
  selected,
  disabled,
  onPress,
}: {
  name: string;
  selected: boolean;
  disabled: boolean;
  onPress: (selected: boolean) => void;
}) {
  const styles = useStyles();
  // Reacts to the tap itself, not only once the label is stored.
  const [shown, setShown] = useInstant(selected);
  return (
    <Pressable
      style={({ pressed }) => [styles.label, shown && styles.selected, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityState={{ selected: shown }}
      disabled={disabled}
      onPress={() => {
        setShown(!shown);
        onPress(!shown);
      }}
    >
      <Text style={[styles.labelText, shown && styles.selectedText]}>{name}</Text>
    </Pressable>
  );
}

const useStyles = createStyles((colors) => ({
  track: { height: 4, borderRadius: 2, backgroundColor: colors.border, overflow: 'hidden' },
  progress: { height: 4, borderRadius: 2, backgroundColor: colors.primary },
  name: { fontSize: 28, fontWeight: '700', color: colors.text, marginTop: spacing.l },
  hint: { fontSize: 15, color: colors.muted, marginTop: spacing.xs, marginBottom: spacing.l },
  labels: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s, marginBottom: spacing.s },
  // Two next to each other.
  label: {
    flexBasis: '45%',
    flexGrow: 1,
    minHeight: 52,
    justifyContent: 'center',
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.xs,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  selected: { backgroundColor: colors.primary, borderColor: colors.primary },
  pressed: { opacity: 0.6 },
  labelText: { fontSize: 15, color: colors.text },
  selectedText: { color: colors.primaryText, fontWeight: '600' },
  newLabel: { fontSize: 15, color: colors.primary, fontWeight: '600' },
  result: { alignItems: 'center', paddingTop: spacing.xl },
  centered: { textAlign: 'center' },
  footer: { flexDirection: 'row', gap: spacing.s },
  half: { flex: 1 },
}));
