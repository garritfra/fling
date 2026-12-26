import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState, type ComponentProps } from 'react';
import { View } from 'react-native';
import type { Checklist, WithId } from '../../../../schema';
import { useReadySession } from '../../../core/session';
import { useI18n } from '../../../i18n';
import { Card, Row } from '../../../ui/components';
import { NamePage, SheetFrame, SheetPage } from '../../../ui/sheets';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { useShoppingItems } from '../../shopping/api';
import { createChecklist, useChecklistItems } from '../api';
import { openCounts } from '../entries';

/** All lists, to switch between them, and the way to a new one. `null` stands for the shopping list. */
export function ListsSheet({
  lists,
  currentId,
  onOpen,
  onClose,
}: {
  lists: WithId<Checklist>[];
  currentId: string | null;
  onOpen: (id: string | null) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const { household } = useReadySession();
  const shoppingItems = useShoppingItems(household.id);
  const items = useChecklistItems(household.id);
  const [creating, setCreating] = useState(false);

  // As many as the shopping list has rows: entries for the same item are shown as one.
  const toBuy = useMemo(
    () => new Set(shoppingItems.data.filter((item) => !item.checkedAt).map((item) => item.ingredientId)).size,
    [shoppingItems.data],
  );
  const counts = useMemo(() => openCounts(items.data), [items.data]);
  const back = creating ? () => setCreating(false) : undefined;

  const row = (id: string | null, name: string, icon: ComponentProps<typeof Ionicons>['name'], count: number) => (
    <ListRow
      key={id}
      name={name}
      icon={icon}
      count={count}
      current={id === currentId}
      onPress={() => {
        onOpen(id);
        onClose();
      }}
    />
  );

  return (
    <SheetFrame onBack={back} onClose={onClose}>
      {creating ? (
        <NamePage
          title={t('lists.new')}
          value=""
          onSave={(name) => onOpen(createChecklist(household.id, name))}
          onBack={back}
          onClose={onClose}
        />
      ) : (
        <SheetPage title={t('lists.title')} onClose={onClose}>
          <View style={styles.cards}>
            <Card>{row(null, t('shopping.title'), 'cart-outline', toBuy)}</Card>
            {lists.length > 0 && (
              <Card>{lists.map((list) => row(list.id, list.name, 'list-outline', counts.get(list.id) ?? 0))}</Card>
            )}
            <Card>
              <Row title={t('lists.new')} icon="add" tone="accent" chevron onPress={() => setCreating(true)} />
            </Card>
          </View>
        </SheetPage>
      )}
    </SheetFrame>
  );
}

function ListRow({
  name,
  icon,
  count,
  current,
  onPress,
}: {
  name: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  count: number;
  current: boolean;
  onPress: () => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  return (
    <Row
      title={name}
      detail={t('lists.open', { count })}
      icon={icon}
      trailing={current ? <Ionicons name="checkmark" size={22} color={colors.primary} /> : undefined}
      accessibilityRole="radio"
      checked={current}
      onPress={onPress}
    />
  );
}

const useStyles = createStyles(() => ({ cards: { gap: spacing.m } }));
