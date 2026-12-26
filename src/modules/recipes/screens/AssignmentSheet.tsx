import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Ingredient, WithId } from '../../../../schema';
import { useI18n } from '../../../i18n';
import { normalizeName, similarIngredients } from '../../../lib/catalog';
import { Button, Input, Section } from '../../../ui/components';
import { SheetFrame } from '../../../ui/sheets';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { targetForName, type EditorLine, type EditorTarget } from '../editor';

/** The item a line belongs to. The text of the line is changed directly in the form. */
export function AssignmentSheet({
  line,
  catalog,
  onClose,
  onSave,
  onOpenArticle,
  onRemove,
}: {
  line: EditorLine;
  catalog: WithId<Ingredient>[];
  onClose: () => void;
  onSave: (target: EditorTarget) => void;
  /** Commits the assignment like "Done" and then opens the item sheet. */
  onOpenArticle: (target: EditorTarget, ingredientId: string) => void;
  onRemove: () => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const lineTarget = line.target;
  const insets = useSafeAreaInsets();
  /** Item name changed by the user; `null` means: as in the line. */
  const [nameOverride, setNameOverride] = useState<string | null>(null);
  const [pickedId, setPickedId] = useState<string | null>(null);

  const lineName =
    lineTarget.type === 'new' ? lineTarget.name : (catalog.find((i) => i.id === lineTarget.ingredientId)?.name ?? '');
  const name = nameOverride ?? lineName;
  const target: EditorTarget = pickedId
    ? { type: 'existing', ingredientId: pickedId }
    : nameOverride === null
      ? lineTarget
      : targetForName(name, catalog);

  const currentId = target.type === 'existing' ? target.ingredientId : undefined;
  const candidates = useMemo(() => {
    const filter = normalizeName(name);
    if (!filter) return [];
    const current = catalog.find((i) => i.id === currentId);
    // Similar items first, then everything that contains the text anywhere.
    const found = [
      ...similarIngredients(name, catalog),
      ...catalog.filter((i) => [i.nameNormalized, ...i.aliases].some((n) => n.includes(filter))),
    ].filter((i) => i.id !== currentId);
    return [...new Set([...(current ? [current] : []), ...found])].slice(0, 5);
  }, [catalog, name, currentId]);

  const valid = target.type === 'existing' || target.name !== '';

  return (
    <SheetFrame onClose={onClose}>
      <ScrollView
        style={styles.sheet}
        // Keeps the last button from being covered by the system bar.
        contentContainerStyle={[styles.sheetContent, { paddingBottom: spacing.xl + insets.bottom }]}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.sheetTitle}>{line.raw}</Text>

        <Section title={t('item.title')}>
          <Input
            value={name}
            onChangeText={(value) => {
              setNameOverride(value);
              setPickedId(null);
            }}
            placeholder={t('form.itemName')}
          />
          {candidates.map((candidate) => (
            <Pressable
              key={candidate.id}
              style={styles.candidate}
              onPress={() => {
                setPickedId(candidate.id);
                setNameOverride(candidate.name);
              }}
            >
              <Text style={styles.candidateName}>{candidate.name}</Text>
              {candidate.id === currentId && <Ionicons name="checkmark" size={20} color={colors.primary} />}
            </Pressable>
          ))}
          {target.type === 'new' && target.name !== '' && (
            <Text style={styles.muted}>
              {t('form.itemMissing', { name: target.name })}
            </Text>
          )}
          {target.type === 'existing' && (
            <Button
              title={t('form.openItem')}
              variant="secondary"
              onPress={() => onOpenArticle(target, target.ingredientId)}
            />
          )}
        </Section>

        <Button title={t('common.done')} disabled={!valid} onPress={() => onSave(target)} />
        <Button title={t('form.removeLine')} variant="danger" onPress={onRemove} />
        <Button title={t('common.cancel')} variant="secondary" onPress={onClose} />
      </ScrollView>
    </SheetFrame>
  );
}

const useStyles = createStyles((colors) => ({
  muted: { color: colors.muted },
  // Only as tall as the content, otherwise the ScrollView fills all the space up to the limit.
  sheet: { flexGrow: 0, flexShrink: 1 },
  sheetContent: { padding: spacing.xl, gap: spacing.m },
  sheetTitle: { fontSize: 20, fontWeight: '700', color: colors.text },
  candidate: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: spacing.m,
  },
  candidateName: { flex: 1, fontSize: 16, color: colors.text },
}));
