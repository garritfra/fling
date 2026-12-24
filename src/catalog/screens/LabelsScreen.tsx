import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Label, WithId } from '../../../schema';
import { useReadySession } from '../../core/session';
import { useI18n } from '../../i18n';
import { normalizeName } from '../../lib/catalog';
import { labelsInDefaultOrder } from '../../lib/lists';
import { Input, KeyboardAvoid, Section } from '../../ui/components';
import { afterClosing } from '../../ui/sheets';
import { Inert, SelectButton, SelectionActions, SelectionHeader, SelectionMark, useSelection } from '../../ui/selection';
import { createStyles, spacing, useColors } from '../../ui/theme';
import { useLabelActions } from '../actions';
import { KeepSheet, LabelMenu } from '../CatalogSheets';
import { createLabel, useIngredients, useLabels, useLists } from '../api';

/** Create, rename, merge and delete the household's labels. */
export function LabelsScreen() {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { household } = useReadySession();
  const headerHeight = useHeaderHeight();
  const hid = household.id;
  const labels = useLabels(hid);
  const ingredients = useIngredients(hid);
  const lists = useLists(hid);
  const [newName, setNewName] = useState('');
  const actions = useLabelActions(hid);
  const [menuFor, setMenuFor] = useState<WithId<Label> | null>(null);
  const [merging, setMerging] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  /** After creating a label, scroll to it (at the end) as soon as it is in the list. */
  const scrollToNew = useRef(false);

  // Labels in the order of the list "All".
  const orderedLabels = useMemo(() => labelsInDefaultOrder(labels.data, lists.data), [labels.data, lists.data]);

  const existing = useMemo(() => (labels.loaded ? new Set(labels.data.map((l) => l.id)) : undefined), [labels.loaded, labels.data]);
  const selection = useSelection(existing);

  // Also wait for items and lists: deleting only cleans up what is known here.
  if (!labels.loaded || !ingredients.loaded || !lists.loaded) return null;

  const articleCount = (labelId: string) =>
    ingredients.data.filter((ingredient) => ingredient.labelIds.includes(labelId)).length;

  const selected = orderedLabels.filter((label) => selection.ids?.includes(label.id));

  function addLabel() {
    const wanted = newName.trim();
    setNewName('');
    if (!wanted) return;
    // If the label already exists, no second one is created.
    if (labels.data.some((label) => normalizeName(label.name) === normalizeName(wanted))) return;
    createLabel(hid, wanted);
    scrollToNew.current = true;
  }

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      {orderedLabels.length > 0 && (
        <View style={styles.toolbar}>
          {selection.active ? (
            <SelectionHeader selection={selection} visible={orderedLabels.map((label) => label.id)} />
          ) : (
            <SelectButton onPress={() => selection.start()} />
          )}
        </View>
      )}
      <KeyboardAvoid offset={headerHeight}>
        <ScrollView
          ref={scroll}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          onContentSizeChange={() => {
            if (!scrollToNew.current) return;
            scrollToNew.current = false;
            scroll.current?.scrollToEnd();
          }}
        >
          <Inert when={selection.active}>
            <Text style={styles.hint}>{t('labels.hint')}</Text>
            <Pressable style={styles.link} hitSlop={8} accessibilityRole="link" onPress={() => router.push('/lists')}>
              <Text style={styles.linkText}>{t('labels.toLists')}</Text>
              <Ionicons name="chevron-forward" size={16} color={colors.primary} />
            </Pressable>
          </Inert>

          <Section title={t('nav.labels')}>
            {orderedLabels.length === 0 && (
              <Text style={styles.hint}>{t('labels.empty')}</Text>
            )}
            {orderedLabels.map((label) => (
              <LabelRow
                key={label.id}
                name={label.name}
                articleCount={articleCount(label.id)}
                selected={selection.active ? selected.includes(label) : undefined}
                onPress={() => (selection.active ? selection.toggle(label.id) : setMenuFor(label))}
                onLongPress={() => (selection.active ? selection.toggle(label.id) : selection.start(label.id))}
              />
            ))}
            {!selection.active && (
              <Input
                value={newName}
                onChangeText={setNewName}
                placeholder={t('labels.new')}
                returnKeyType="done"
                submitBehavior="submit"
                onSubmitEditing={addLabel}
              />
            )}
          </Section>
        </ScrollView>
      </KeyboardAvoid>
      {selection.active && (
        <SelectionActions
          inset={false}
          actions={[
            { title: t('common.merge'), icon: 'git-merge-outline', disabled: selected.length < 2, onPress: () => setMerging(true) },
            {
              title: t('common.delete'),
              icon: 'trash-outline',
              danger: true,
              disabled: selected.length === 0,
              onPress: () => actions.remove(selected, selection.stop),
            },
          ]}
        />
      )}
      {menuFor && (
        <LabelMenu
          householdId={hid}
          label={menuFor}
          actions={[
            {
              title: t('labels.show'),
              detail: t('labels.itemCount', { count: articleCount(menuFor.id) }),
              icon: 'list-outline',
              disabled: articleCount(menuFor.id) === 0,
              onPress: () => router.navigate({ pathname: '/articles', params: { label: menuFor.id, at: String(Date.now()) } }),
            },
          ]}
          onClose={() => setMenuFor(null)}
        />
      )}
      {merging && (
        <KeepSheet
          title={t('common.keepTitle')}
          hint={t('labels.keepHint')}
          options={selected}
          onChoose={(kept) => {
            setMerging(false);
            afterClosing(() => actions.merge(kept, selected.filter((label) => label.id !== kept.id), selection.stop));
          }}
          onClose={() => setMerging(false)}
        />
      )}
    </SafeAreaView>
  );
}

function LabelRow({
  name,
  articleCount,
  selected,
  onPress,
  onLongPress,
}: {
  name: string;
  articleCount: number;
  /** `undefined` while nothing is being selected. */
  selected: boolean | undefined;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const selecting = selected !== undefined;
  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      accessibilityRole={selecting ? 'checkbox' : 'button'}
      accessibilityState={selecting ? { checked: selected } : undefined}
      onPress={onPress}
      onLongPress={onLongPress}
    >
      {selecting && <SelectionMark selected={selected} />}
      <Text style={styles.name} numberOfLines={1}>
        {name}
      </Text>
      <Text style={styles.count}>{t('labels.itemCount', { count: articleCount })}</Text>
      {!selecting && <Ionicons name="ellipsis-vertical" size={20} color={colors.muted} />}
    </Pressable>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.l, paddingBottom: 80 },
  hint: { color: colors.muted },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    marginTop: spacing.s,
    marginBottom: spacing.xl,
  },
  linkText: { color: colors.primary, fontWeight: '600' },
  toolbar: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: spacing.l },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    minHeight: 48,
    paddingHorizontal: spacing.m,
    borderRadius: 10,
    backgroundColor: colors.surface,
  },
  pressed: { opacity: 0.6 },
  name: { flex: 1, fontSize: 16, color: colors.text },
  count: { color: colors.muted, fontVariant: ['tabular-nums'] },
}));
