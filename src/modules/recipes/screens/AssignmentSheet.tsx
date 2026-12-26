import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import type { Ingredient, WithId } from '../../../../schema';
import { useI18n } from '../../../i18n';
import { normalizeName, similarIngredients } from '../../../lib/catalog';
import { Card, Input, Row } from '../../../ui/components';
import { ActionRows, Sheet, type MenuAction } from '../../../ui/sheets';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { targetForName, type EditorLine, type EditorTarget } from '../editor';

/** The item a line belongs to: tapping one assigns it. The text of the line is changed directly in the form. */
export function AssignmentSheet({
  line,
  catalog,
  onClose,
  onAssign,
  onOpenArticle,
  onRemove,
}: {
  line: EditorLine;
  catalog: WithId<Ingredient>[];
  onClose: () => void;
  onAssign: (target: EditorTarget) => void;
  onOpenArticle: (ingredientId: string) => void;
  onRemove: () => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { target } = line;
  const assignedId = target.type === 'existing' ? target.ingredientId : undefined;
  const assigned = catalog.find((i) => i.id === assignedId);
  const [text, setText] = useState(target.type === 'new' ? target.name : (assigned?.name ?? ''));

  const candidates = useMemo(() => {
    const filter = normalizeName(text);
    if (!filter) return [];
    // An exact match first, then similar items, then everything that contains the text anywhere.
    const exact = targetForName(text, catalog);
    const found = [
      ...catalog.filter((i) => exact.type === 'existing' && i.id === exact.ingredientId),
      ...similarIngredients(text, catalog),
      ...catalog.filter((i) => [i.nameNormalized, ...i.aliases].some((n) => n.includes(filter))),
    ];
    return [...new Set(found)].slice(0, 5);
  }, [catalog, text]);

  /** What the text stands for if there is no such item yet. */
  const typed = targetForName(text, catalog);
  const created = typed.type === 'new' && typed.name !== '' ? typed : undefined;
  const check = <Ionicons name="checkmark" size={22} color={colors.primary} />;

  const actions: MenuAction[] = [
    { title: t('form.removeLine'), icon: 'trash-outline', danger: true, onPress: onRemove },
  ];
  if (assigned) {
    actions.push({
      title: t('form.openItem'),
      detail: assigned.name,
      icon: 'pricetag-outline',
      chevron: true,
      onPress: () => onOpenArticle(assigned.id),
    });
  }

  return (
    <Sheet title={line.raw} subtitle={t('form.whichItem')} onClose={onClose}>
      <View style={styles.content}>
        <Input
          value={text}
          onChangeText={setText}
          placeholder={t('items.searchOrCreate')}
          accessibilityLabel={t('items.searchOrCreate')}
        />
        {(candidates.length > 0 || created) && (
          <Card>
            {candidates.map(({ id, name }) => (
              <Row
                key={id}
                title={name}
                accessibilityRole="radio"
                checked={id === assignedId}
                trailing={id === assignedId ? check : undefined}
                onPress={() => onAssign({ type: 'existing', ingredientId: id })}
              />
            ))}
            {created && (
              <Row
                title={t('items.create', { name: created.name })}
                detail={t('form.createdOnSave')}
                icon="add"
                tone="accent"
                accessibilityRole="radio"
                checked={target.type === 'new' && target.name === created.name}
                trailing={target.type === 'new' && target.name === created.name ? check : undefined}
                onPress={() => onAssign(created)}
              />
            )}
          </Card>
        )}
        <View>
          <ActionRows actions={actions} />
        </View>
      </View>
    </Sheet>
  );
}

const useStyles = createStyles(() => ({ content: { gap: spacing.l } }));
