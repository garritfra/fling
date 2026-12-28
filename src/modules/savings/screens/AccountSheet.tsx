import { useRef, useState } from 'react';
import type { SavingsAccount, WithId } from '../../../../schema';
import { useI18n } from '../../../i18n';
import { Button, Input, type InputRef } from '../../../ui/components';
import { Sheet } from '../../../ui/sheets';
import { createAccount, updateAccount } from '../api';
import { parseAmount } from '../money';
import { useSavings } from '../useSavings';
import { OwnerChips } from './OwnerChips';
import { FieldLabel, Hint } from './parts';

/** Creates an account, or edits one. */
export function AccountSheet({ account, onClose }: { account?: WithId<SavingsAccount>; onClose: () => void }) {
  const { t } = useI18n();
  const view = useSavings();
  const { householdId, me } = view;
  const [name, setName] = useState(account?.name ?? '');
  const [balance, setBalance] = useState('');
  const [personId, setPersonId] = useState(account?.personId);
  const [note, setNote] = useState(account?.note ?? '');
  const nameField = useRef<InputRef>(null);
  const [saved, setSaved] = useState<string>();
  const amount = parseAmount(balance);
  const incomplete = !name.trim() || (!account && isNaN(amount));
  const unsaved = account
    ? name !== account.name || personId !== account.personId || note !== (account.note ?? '')
    : !!name.trim() && !!balance.trim();

  function save() {
    const fields = { name: name.trim(), personId, note: note.trim() || undefined };
    if (account) updateAccount(householdId, account.id, fields);
    else createAccount(householdId, fields, amount, me.id);
  }

  /** Most people have several, and enter them one after the other. Who they belong to often stays the same. */
  function saveAndContinue() {
    save();
    setSaved(name.trim());
    setName('');
    setBalance('');
    nameField.current?.focus();
  }

  return (
    <Sheet
      title={t(account ? 'savings.editAccount' : 'savings.newAccount')}
      unsaved={unsaved}
      onClose={onClose}
      footer={
        <>
          {!account && (
            <Button title={t('savings.createAnother')} variant="secondary" disabled={incomplete} onPress={saveAndContinue} />
          )}
          <Button
            title={t(account ? 'common.save' : saved && !name.trim() ? 'savings.done' : 'savings.createAccount')}
            disabled={incomplete && !(saved && !name.trim() && !balance.trim())}
            onPress={() => {
              if (!incomplete) save();
              onClose();
            }}
          />
        </>
      }
    >
      {saved && <Hint>{t('savings.accountCreated', { name: saved })}</Hint>}
      <FieldLabel>{t('common.name')}</FieldLabel>
      <Input
        ref={nameField}
        value={name}
        onChangeText={setName}
        autoFocus={!account}
        placeholder={t('savings.accountExample')}
        accessibilityLabel={t('common.name')}
      />
      {!account && (
        <>
          <FieldLabel>{t('savings.balance')}</FieldLabel>
          <Input
            value={balance}
            onChangeText={setBalance}
            keyboardType="decimal-pad"
            placeholder="0"
            accessibilityLabel={t('savings.balance')}
          />
          {balance.trim() !== '' && isNaN(amount) && <Hint bad>{t('savings.notAnAmount')}</Hint>}
        </>
      )}
      <OwnerChips label={t('savings.belongsTo')} view={view} value={personId} onChange={setPersonId} />
      {account && (
        <>
          <FieldLabel>{t('savings.note')}</FieldLabel>
          <Input value={note} onChangeText={setNote} accessibilityLabel={t('savings.note')} />
        </>
      )}
    </Sheet>
  );
}
