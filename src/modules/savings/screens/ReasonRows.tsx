import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useI18n } from '../../../i18n';
import { Card, Row } from '../../../ui/components';
import { useColors } from '../../../ui/theme';
import { reasonKey, type Reason } from '../reasons';
import type { SavingsView } from '../useSavings';

/** What money that is no longer in an account was for. */
export function ReasonRows({
  label,
  view,
  reasons,
  free,
  value,
  onChange,
  children,
}: {
  label: string;
  view: SavingsView;
  reasons: Reason[];
  /** What stays free if it was free money. */
  free?: number;
  value: Reason | undefined;
  onChange: (reason: Reason) => void;
  /** Further rows. */
  children?: ReactNode;
}) {
  const { t } = useI18n();
  const colors = useColors();

  function texts(reason: Reason): { title: string; detail: string } {
    switch (reason.kind) {
      case 'free':
        return { title: t('savings.freeMoney'), detail: t('savings.staysFree', { amount: view.money(free ?? 0) }) };
      case 'later':
        return { title: t('savings.notSure'), detail: t('savings.notSureText') };
      case 'moved':
        return {
          title: view.goalName(reason.goalId),
          detail: t('savings.movedTo', { name: view.accountName(reason.accountId) }),
        };
      case 'goal': {
        const reserve = view.savings.goals.find((goal) => goal.id === reason.goalId)?.reserve;
        return { title: view.goalName(reason.goalId), detail: t(reserve ? 'savings.tookFor' : 'savings.paidFor') };
      }
    }
  }

  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Card>
        {reasons.map((reason) => {
          const checked = !!value && reasonKey(value) === reasonKey(reason);
          return (
            <Row
              key={reasonKey(reason)}
              {...texts(reason)}
              accessibilityRole="radio"
              checked={checked}
              trailing={checked ? <Ionicons name="checkmark" size={22} color={colors.primary} /> : <View />}
              onPress={() => onChange(reason)}
            />
          );
        })}
        {children}
      </Card>
    </View>
  );
}
