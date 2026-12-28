import { useState } from 'react';
import { useI18n } from '../../../i18n';
import { offerUndo } from '../../../lib/undo';
import { Button, Row } from '../../../ui/components';
import { Sheet } from '../../../ui/sheets';
import { addEntry } from '../api';
import { reasonLines, reasonsFor, type Reason } from '../reasons';
import { useSavings } from '../useSavings';
import { ReasonRows } from './ReasonRows';

/** Settles that the goals in an account need more than there is. */
export function ShortfallSheet({
  accountId,
  onChangeAmounts,
  onClose,
}: {
  accountId: string;
  /** For everything that is not one goal. */
  onChangeAmounts: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const view = useSavings();
  const { householdId, me, openGoals, ledger, money } = view;
  const [reason, setReason] = useState<Reason>();
  const missing = Math.max(0, -(ledger.free[accountId] ?? 0));
  const goalIds = openGoals.map(({ id }) => id);
  const reasons = reasonsFor(ledger, accountId, missing, goalIds, {}).filter(({ kind }) => kind === 'goal');

  function save() {
    if (!reason) return;
    const lines = reasonLines(reason, accountId, missing, openGoals);
    offerUndo(t('savings.shortfallSettled'), addEntry(householdId, { lines }, me.id));
    onClose();
  }

  return (
    <Sheet
      title={t('savings.whereItWent')}
      subtitle={t('savings.missingIn', { amount: money(missing), name: view.accountName(accountId) })}
      onClose={onClose}
      footer={<Button title={t('common.save')} disabled={!reason || missing === 0} onPress={save} />}
    >
      <ReasonRows label={t('savings.whereItWent')} view={view} reasons={reasons} value={reason} onChange={setReason}>
        <Row
          title={t('savings.somethingElse')}
          detail={t('savings.somethingElseText')}
          chevron
          onPress={onChangeAmounts}
        />
      </ReasonRows>
    </Sheet>
  );
}
