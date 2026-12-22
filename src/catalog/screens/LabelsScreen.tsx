import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Label, WithId } from '../../../schema';
import { useReadySession } from '../../core/session';
import { useI18n, type Translate } from '../../i18n';
import { normalizeName } from '../../lib/catalog';
import { ALL_LIST_ID, labelsInDefaultOrder } from '../../lib/lists';
import { CommitInput, Input, KeyboardAvoid, Section } from '../../ui/components';
import { createStyles, spacing, useColors } from '../../ui/theme';
import { createLabel, deleteLabel, renameLabel, useIngredients, useLabels, useLists } from '../api';

/** What deleting a label entails, for the confirmation. */
function consequences(t: Translate, articleCount: number, listCount: number): string {
  const places: string[] = [];
  if (articleCount > 0) places.push(t('labels.fromItems', { count: articleCount }));
  if (listCount > 0) places.push(t('labels.fromLists', { count: listCount }));
  if (places.length === 0) return t('labels.unused');
  const removed = t('labels.removedFrom', { places: places.join(t('common.and')) });
  return articleCount > 0 ? `${removed} ${t('labels.itemsKept')}` : removed;
}

/** Create, rename and delete the household's labels. */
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
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  /** After creating a label, scroll to it (at the end) as soon as it is in the list. */
  const scrollToNew = useRef(false);

  // Labels in the order of the list "All".
  const orderedLabels = useMemo(() => labelsInDefaultOrder(labels.data, lists.data), [labels.data, lists.data]);

  // Also wait for items and lists: deleting only cleans up what is known here.
  if (!labels.loaded || !ingredients.loaded || !lists.loaded) return null;

  const articleCount = (labelId: string) =>
    ingredients.data.filter((ingredient) => ingredient.labelIds.includes(labelId)).length;

  function confirmDelete(label: WithId<Label>) {
    // "All" contains every label anyway and does not count as a list here.
    const listCount = lists.data.filter((list) => list.id !== ALL_LIST_ID && list.labelIds.includes(label.id)).length;
    Alert.alert(t('common.deleteTitle', { name: label.name }), consequences(t, articleCount(label.id), listCount), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => deleteLabel(hid, label.id, ingredients.data, lists.data),
      },
    ]);
  }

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
          <Text style={styles.hint}>
            {t('labels.hint')}
          </Text>
          <Pressable style={styles.link} hitSlop={8} accessibilityRole="link" onPress={() => router.push('/lists')}>
            <Text style={styles.linkText}>{t('labels.toLists')}</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.primary} />
          </Pressable>

          <Section title={t('nav.labels')}>
            {orderedLabels.length === 0 && (
              <Text style={styles.hint}>{t('labels.empty')}</Text>
            )}
            {orderedLabels.map((label) => (
              <LabelRow
                key={label.id}
                name={label.name}
                articleCount={articleCount(label.id)}
                onRename={(name) => renameLabel(hid, label.id, name)}
                onShowArticles={() =>
                  router.navigate({ pathname: '/articles', params: { label: label.id, at: String(Date.now()) } })
                }
                onDelete={() => confirmDelete(label)}
              />
            ))}
            <Input
              value={newName}
              onChangeText={setNewName}
              placeholder={t('labels.new')}
              returnKeyType="done"
              submitBehavior="submit"
              onSubmitEditing={addLabel}
            />
          </Section>
        </ScrollView>
      </KeyboardAvoid>
    </SafeAreaView>
  );
}

function LabelRow({
  name,
  articleCount,
  onRename,
  onShowArticles,
  onDelete,
}: {
  name: string;
  articleCount: number;
  onRename: (name: string) => void;
  /** To the items tab, filtered by this label. */
  onShowArticles: () => void;
  onDelete: () => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <CommitInput
        style={styles.name}
        value={name}
        onCommit={onRename}
        accessibilityLabel={t('labels.nameOf', { name })}
      />
      <Text
        style={[styles.count, articleCount > 0 && styles.countLink]}
        accessibilityRole="link"
        accessibilityLabel={t('labels.showItems', { name })}
        onPress={articleCount > 0 ? onShowArticles : undefined}
      >
        {t('labels.itemCount', { count: articleCount })}
      </Text>
      <Pressable hitSlop={12} accessibilityLabel={t('labels.delete', { name })} onPress={onDelete}>
        <Ionicons name="trash-outline" size={22} color={colors.danger} />
      </Pressable>
    </View>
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
  countLink: { color: colors.primary },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
  name: { flex: 1 },
  count: { color: colors.muted, minWidth: 72, textAlign: 'right', fontVariant: ['tabular-nums'] },
}));
