import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';
import type { Household, WithId } from '../../../schema';
import { useI18n } from '../../i18n';
import { Card, Row } from '../../ui/components';
import { SheetPage } from '../../ui/sheets';
import { createStyles, spacing, useColors } from '../../ui/theme';
import { Avatar } from './Avatar';

/** All households of the user, to switch between them, and the ways to get another one. */
export function HouseholdsPage({
  households,
  activeId,
  switching,
  onSwitch,
  onNew,
  onJoin,
  onClose,
}: {
  households: WithId<Household>[];
  activeId: string;
  switching: boolean;
  /** `false` if the household cannot be opened right now. */
  onSwitch: (household: WithId<Household>) => Promise<boolean>;
  onNew: () => void;
  onJoin: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  return (
    <SheetPage title={t('household.mine')} onClose={onClose}>
      <View style={styles.rows}>
        <Card>
          {households.map((h) => {
            const active = h.id === activeId;
            return (
              <Row
                key={h.id}
                title={h.name}
                leading={<Avatar name={h.name} />}
                trailing={active ? <Ionicons name="checkmark" size={22} color={colors.primary} /> : undefined}
                accessibilityRole="radio"
                checked={active}
                disabled={switching}
                onPress={async () => {
                  if (active || (await onSwitch(h))) onClose();
                }}
              />
            );
          })}
        </Card>
        <Card>
          <Row title={t('household.new')} icon="add" tone="accent" chevron onPress={onNew} />
          <Row title={t('household.joinWithCode')} icon="enter-outline" tone="accent" chevron onPress={onJoin} />
        </Card>
      </View>
    </SheetPage>
  );
}

const useStyles = createStyles(() => ({ rows: { gap: spacing.m } }));
