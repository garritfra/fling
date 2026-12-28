import { useState } from 'react';
import { View } from 'react-native';
import type { PlannedPayment, SavingsGoal, WithId } from '../../../../schema';
import { useI18n } from '../../../i18n';
import { offerUndo } from '../../../lib/undo';
import { Button, Input } from '../../../ui/components';
import { ActionRows, Sheet } from '../../../ui/sheets';
import { createStyles, spacing } from '../../../ui/theme';
import { newPaymentId, updateGoal } from '../api';
import { amountText, parseAmount } from '../money';
import { useSavings } from '../useSavings';
import { MonthField } from './MonthField';
import { FieldLabel, Hint } from './parts';

/** Plans a bill that a goal will have to pay, or changes one. */
export function PaymentSheet({
  goal,
  payment,
  onClose,
}: {
  goal: WithId<SavingsGoal>;
  payment?: PlannedPayment;
  onClose: () => void;
}) {
  const { t, language } = useI18n();
  const styles = useStyles();
  const { householdId, now } = useSavings();
  const before = { name: payment?.name ?? '', amount: payment ? amountText(payment.amount, language) : '', due: payment?.due };
  const [name, setName] = useState(before.name);
  const [text, setText] = useState(before.amount);
  const [due, setDue] = useState(before.due);
  const amount = parseAmount(text);
  const edited = name !== before.name || text !== before.amount || due !== before.due;
  const payments = goal.payments ?? [];

  function save() {
    const { due: _, ...kept } = payment ?? { id: newPaymentId(householdId) };
    const saved: PlannedPayment = { ...kept, name: name.trim(), amount, ...(due && { due }) };
    updateGoal(householdId, goal.id, {
      payments: payment ? payments.map((other) => (other.id === payment.id ? saved : other)) : [...payments, saved],
    });
    onClose();
  }

  function remove() {
    updateGoal(householdId, goal.id, { payments: payments.filter((other) => other.id !== payment?.id) });
    offerUndo(t('savings.paymentDeleted'), () => updateGoal(householdId, goal.id, { payments }));
    onClose();
  }

  return (
    <Sheet
      title={t(payment ? 'savings.editPayment' : 'savings.addPayment')}
      subtitle={goal.name}
      unsaved={payment ? edited : !!name.trim() && !!text.trim()}
      onClose={onClose}
      footer={
        <Button
          title={t(payment ? 'common.save' : 'savings.addPayment')}
          disabled={!name.trim() || !(amount > 0) || !edited}
          onPress={save}
        />
      }
    >
      <FieldLabel>{t('common.name')}</FieldLabel>
      <Input
        value={name}
        onChangeText={setName}
        autoFocus={!payment}
        placeholder={t('savings.paymentExample')}
        accessibilityLabel={t('common.name')}
      />
      <FieldLabel>{t('savings.amount')}</FieldLabel>
      <Input
        value={text}
        onChangeText={setText}
        keyboardType="decimal-pad"
        placeholder="0"
        accessibilityLabel={t('savings.amount')}
      />
      {text.trim() !== '' && !(amount > 0) && <Hint bad>{t('savings.notAnAmount')}</Hint>}
      <View style={styles.apart}>
        <MonthField title={t('savings.when')} value={due} now={now} onChange={setDue} />
      </View>
      {payment && (
        <View style={styles.apart}>
          <ActionRows
            actions={[{ title: t('savings.deletePayment'), icon: 'trash-outline', danger: true, onPress: remove }]}
          />
        </View>
      )}
    </Sheet>
  );
}

const useStyles = createStyles(() => ({ apart: { marginTop: spacing.l } }));
