import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, SectionList, Text, ToastAndroid, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ShoppingItem, ShoppingSource, Unit, WithId } from '../../../../schema';
import { ArticleSheet, ArticleSortingRun } from '../../../catalog/ArticleSheet';
import { createIngredient, useIngredients, useLabels, useLists } from '../../../catalog/api';
import { useDeviceValue } from '../../../core/deviceStorage';
import { useReadySession } from '../../../core/session';
import { findIngredient } from '../../../lib/catalog';
import { ALL_LIST_ID, ALL_LIST_NAME, customLists, listLabelIds, placement } from '../../../lib/lists';
import { parseAmount, parseIngredientLine } from '../../../lib/parseIngredientLine';
import { formatAmount } from '../../../lib/units';
import { Chip, CommitInput, Input, Section as FormSection } from '../../../ui/components';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { useRecipes } from '../../recipes/api';
import { addShoppingItems, deleteShoppingItems, setChecked, setShoppingItemAmount, useShoppingItems } from '../api';
import { buildListView, formatTotals, type ShoppingGroup } from '../grouping';

interface Section {
  key: string;
  kind: 'label' | 'unlabeled' | 'hidden' | 'done';
  title: string;
  data: ShoppingGroup[];
}

export function ShoppingListScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { households, household, me, people } = useReadySession();
  const hid = household.id;
  const ingredients = useIngredients(hid);
  const labels = useLabels(hid);
  const lists = useLists(hid);
  const items = useShoppingItems(hid);
  const recipes = useRecipes(hid);

  // Welche Liste gewählt ist, merkt sich das Gerät – die Listen selbst gehören dem Haushalt.
  const [storedListId, setListId] = useDeviceValue(`fling:list:${hid}`);
  const ownLists = useMemo(() => customLists(lists.data), [lists.data]);
  const listId = ownLists.some((list) => list.id === storedListId) ? (storedListId as string) : ALL_LIST_ID;

  const [text, setText] = useState('');
  /** Geöffnetes Artikel-Blatt: der Artikel und ob es um seine offenen oder erledigten Einträge geht. */
  const [opened, setOpened] = useState<{ ingredientId: string; done: boolean } | null>(null);
  const [sorting, setSorting] = useState<string[] | null>(null);

  const orderedLabelIds = useMemo(
    () => listLabelIds(listId, lists.data.find((list) => list.id === listId), labels.data),
    [listId, lists.data, labels.data],
  );
  const view = useMemo(
    () => buildListView(items.data, ingredients.data, labels.data, orderedLabelIds),
    [items.data, ingredients.data, labels.data, orderedLabelIds],
  );

  const sections = useMemo(() => {
    const result: Section[] = view.sections.map((s) => ({ key: s.labelId, kind: 'label', title: s.title, data: s.groups }));
    if (view.unlabeled.length > 0) result.push({ key: 'unlabeled', kind: 'unlabeled', title: 'Ohne Label', data: view.unlabeled });
    if (view.hiddenCount > 0) result.push({ key: 'hidden', kind: 'hidden', title: '', data: [] });
    if (view.done.length > 0) result.push({ key: 'done', kind: 'done', title: 'Erledigt', data: view.done });
    return result;
  }, [view]);

  const openedGroup = opened
    ? [...view.sections.flatMap((s) => s.groups), ...view.unlabeled, ...view.done].find(
        (group) => group.ingredientId === opened.ingredientId && group.items.some((item) => !!item.checkedAt === opened.done),
      )
    : undefined;

  const personName = (personId: string) => people.find((p) => p.id === personId)?.displayName ?? 'Unbekannt';

  function sourceLabel(source: ShoppingSource): string {
    if (source.type === 'manual') return 'Manuell';
    if (source.type === 'mealPlan') return 'Wochenplan';
    return recipes.data.find((r) => r.id === source.recipeId)?.name ?? 'Rezept';
  }

  const editList = (id: string) => router.push({ pathname: '/list/[id]', params: { id } });

  function submit() {
    const parsed = parseIngredientLine(text);
    if (!parsed.name) return;
    const match = findIngredient(parsed.name, ingredients.data);
    // Neue Artikel entstehen ohne Rückfrage und ohne Label – sie stehen dann unter „Ohne Label“.
    const ingredientId = match?.id ?? createIngredient(hid, parsed.name);
    addShoppingItems(hid, [{ ingredientId, amount: parsed.amount, unit: parsed.unit }], { type: 'manual' }, me.id);
    setText('');

    // Trägt der Artikel nur Labels anderer Listen, erscheint er hier nicht. Das soll niemand suchen müssen.
    const existing = new Set(labels.data.map((label) => label.id));
    if (match && placement(match.labelIds, orderedLabelIds, existing).type === 'hidden' && Platform.OS === 'android') {
      ToastAndroid.show(`„${match.name}“ hinzugefügt – steht in einer anderen Liste`, ToastAndroid.SHORT);
    }
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Einkaufsliste</Text>
        {households.length > 1 && (
          <Text style={styles.household} numberOfLines={1}>
            {household.name}
          </Text>
        )}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.listBar}
        contentContainerStyle={styles.listBarContent}
        keyboardShouldPersistTaps="handled"
      >
        {/* Lang drücken öffnet die Liste zum Bearbeiten. */}
        <Chip
          label={ALL_LIST_NAME}
          selected={listId === ALL_LIST_ID}
          onPress={() => setListId(ALL_LIST_ID)}
          onLongPress={() => editList(ALL_LIST_ID)}
        />
        {ownLists.map((list) => (
          <Chip
            key={list.id}
            label={list.name}
            selected={list.id === listId}
            onPress={() => setListId(list.id)}
            onLongPress={() => editList(list.id)}
          />
        ))}
        <Pressable
          style={styles.editLists}
          hitSlop={8}
          accessibilityLabel="Listen bearbeiten"
          onPress={() => router.push('/lists')}
        >
          <Ionicons name="options-outline" size={18} color={colors.primary} />
          <Text style={styles.editListsText}>Listen</Text>
        </Pressable>
      </ScrollView>

      <View style={styles.inputRow}>
        <Input
          style={styles.input}
          value={text}
          onChangeText={setText}
          placeholder="Was fehlt? z. B. 2 l Milch"
          returnKeyType="done"
          submitBehavior="submit"
          onSubmitEditing={submit}
        />
      </View>

      {/* Erst zeigen, wenn die gemerkte Liste bekannt ist – sonst springt die Ansicht beim Start. */}
      {storedListId !== undefined && (
        <SectionList
          sections={sections}
          keyExtractor={(group) => group.ingredientId}
          contentContainerStyle={styles.list}
          stickySectionHeadersEnabled={false}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={items.loaded ? <Text style={styles.empty}>Die Liste ist leer.</Text> : undefined}
          renderSectionHeader={({ section }) => {
            if (section.kind === 'hidden') {
              return (
                <Pressable style={styles.hidden} onPress={() => setListId(ALL_LIST_ID)}>
                  <Text style={styles.hiddenText}>
                    {view.hiddenCount === 1
                      ? '1 weiterer Eintrag in anderen Listen'
                      : `${view.hiddenCount} weitere Einträge in anderen Listen`}
                  </Text>
                  <Ionicons name="chevron-forward" size={16} color={colors.muted} />
                </Pressable>
              );
            }
            return (
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>{section.title}</Text>
                {section.kind === 'unlabeled' && (
                  <Pressable hitSlop={8} onPress={() => setSorting(section.data.flatMap((g) => g.ingredient?.id ?? []))}>
                    <Text style={styles.action}>Einsortieren</Text>
                  </Pressable>
                )}
                {section.kind === 'done' && (
                  <Pressable hitSlop={8} onPress={() => deleteShoppingItems(hid, section.data.flatMap((g) => g.items))}>
                    <Text style={styles.action}>Erledigte leeren</Text>
                  </Pressable>
                )}
              </View>
            );
          }}
          renderItem={({ item: group, section }) => {
            const done = section.kind === 'done';
            return (
              <View style={styles.row}>
                <Pressable
                  hitSlop={8}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: done }}
                  onPress={() => setChecked(hid, group.items, !done, me.id)}
                >
                  <Ionicons
                    name={done ? 'checkmark-circle' : 'ellipse-outline'}
                    size={26}
                    color={done ? colors.muted : colors.primary}
                  />
                </Pressable>
                <Pressable style={styles.rowText} onPress={() => setOpened({ ingredientId: group.ingredientId, done })}>
                  <Text style={[styles.name, done && styles.doneText]}>{group.name}</Text>
                  <Text style={styles.amount}>{formatTotals(group.totals)}</Text>
                </Pressable>
              </View>
            );
          }}
        />
      )}

      {opened && (
        <ArticleSheet householdId={hid} ingredientId={opened.ingredientId} onClose={() => setOpened(null)}>
          {openedGroup && (
            <FormSection title={opened.done ? 'Erledigt' : 'Auf der Liste'}>
              {openedGroup.items.map((item) => {
                const recipeId = item.source.type === 'manual' ? undefined : item.source.recipeId;
                const recipeExists = recipes.data.some((r) => r.id === recipeId);
                return (
                  <EntryRow
                    key={item.id}
                    item={item}
                    detail={`${sourceLabel(item.source)} · ${personName(item.createdBy)}`}
                    onChangeAmount={(amount, unit) => setShoppingItemAmount(hid, item.id, amount, unit)}
                    onOpenRecipe={
                      recipeId && recipeExists
                        ? () => {
                            setOpened(null);
                            router.push({ pathname: '/recipe/[id]', params: { id: recipeId } });
                          }
                        : undefined
                    }
                    onDelete={() => deleteShoppingItems(hid, [item])}
                  />
                );
              })}
            </FormSection>
          )}
        </ArticleSheet>
      )}

      {sorting && <ArticleSortingRun householdId={hid} ingredientIds={sorting} onClose={() => setSorting(null)} />}
    </SafeAreaView>
  );
}

/** Ein Eintrag des Artikels: Menge änderbar, Herkunft (bei Rezepten als Link), Löschen. */
function EntryRow({
  item,
  detail,
  onChangeAmount,
  onOpenRecipe,
  onDelete,
}: {
  item: WithId<ShoppingItem>;
  detail: string;
  onChangeAmount: (amount?: number, unit?: Unit) => void;
  onOpenRecipe?: () => void;
  onDelete: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const stored = item.amount !== undefined ? formatAmount(item.amount, item.unit ?? 'stk') : '';

  function commit(text: string) {
    const parsed = parseAmount(text);
    // Nicht lesbar: Das Feld zeigt wieder den gespeicherten Wert.
    if (!parsed) return false;
    if (parsed.amount !== item.amount || parsed.unit !== item.unit) onChangeAmount(parsed.amount, parsed.unit);
  }

  return (
    <View style={styles.source}>
      <CommitInput
        style={styles.entryAmount}
        value={stored}
        onCommit={commit}
        allowEmpty
        placeholder="Menge"
        accessibilityLabel="Menge des Eintrags"
      />
      <Text style={[styles.sourceText, onOpenRecipe && styles.sourceLink]} onPress={onOpenRecipe}>
        {detail}
      </Text>
      <Pressable hitSlop={8} onPress={onDelete} accessibilityLabel="Eintrag löschen">
        <Ionicons name="trash-outline" size={18} color={colors.danger} />
      </Pressable>
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: spacing.l, paddingTop: spacing.m },
  title: { fontSize: 28, fontWeight: '700', color: colors.text },
  household: { fontSize: 15, color: colors.muted },
  // Nicht schrumpfen lassen: Sonst drückt eine lange Liste die Chips zusammen.
  listBar: { flexGrow: 0, flexShrink: 0, marginTop: spacing.m },
  listBarContent: { paddingHorizontal: spacing.l, gap: spacing.s, alignItems: 'center' },
  editLists: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.s,
    paddingHorizontal: spacing.s,
  },
  editListsText: { color: colors.primary, fontWeight: '600' },
  inputRow: { padding: spacing.l },
  input: { fontSize: 17 },
  list: { paddingHorizontal: spacing.l, paddingBottom: 120 },
  empty: { textAlign: 'center', color: colors.muted, marginTop: spacing.xl },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.l,
    marginBottom: spacing.s,
  },
  sectionTitle: { fontSize: 13, fontWeight: '600', color: colors.muted, textTransform: 'uppercase' },
  action: { color: colors.primary, fontWeight: '600' },
  hidden: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.l,
    paddingVertical: spacing.s,
  },
  hiddenText: { color: colors.muted },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    backgroundColor: colors.surface,
    borderRadius: 10,
    marginBottom: spacing.xs,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.m,
  },
  rowText: { flex: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { fontSize: 17, color: colors.text, flexShrink: 1 },
  doneText: { color: colors.muted, textDecorationLine: 'line-through' },
  amount: { fontSize: 15, color: colors.muted, marginLeft: spacing.s },
  source: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
  entryAmount: { width: 104, paddingVertical: spacing.s },
  sourceText: { flex: 1, color: colors.text },
  sourceLink: { color: colors.primary },
}));
