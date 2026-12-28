import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { SavingsAccount, WithId } from '../../../../schema';
import { useLast } from '../../../core/useLast';
import { useI18n } from '../../../i18n';
import { offerUndo } from '../../../lib/undo';
import { Button, Card, Centered, Row } from '../../../ui/components';
import { MenuSheet, MoreButton, afterClosing } from '../../../ui/sheets';
import { createStyles, spacing } from '../../../ui/theme';
import { RowsAction, RowsHeader } from '../../shopping/screens/CheckRow';
import { closeAccount, reopenAccount } from '../api';
import { potOf } from '../ledger';
import { useSavings, type SavingsView } from '../useSavings';
import { AccountSheet } from './AccountSheet';
import { AmountsSheet } from './AmountsSheet';
import { GoalIcon } from './GoalIcon';
import { EditMark } from './GoalScreen';
import { History } from './History';
import { Bar, Hero, Hint, Shortfall } from './parts';
import { ShortfallSheet } from './ShortfallSheet';
import { UpdateSheet } from './UpdateSheet';

/** `focus`: the goal whose amount was tapped. */
type Open = { sheet: 'menu' | 'edit' | 'update' | 'shortfall' } | { sheet: 'amounts'; focus?: string };

export function AccountScreen() {
  const { t } = useI18n();
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const view = useSavings();
  const account = useLast(view.savings.accounts.find((other) => other.id === id));
  if (!view.loaded) return null;
  if (!account) {
    return (
      <Centered>
        <Text style={styles.muted}>{t('savings.accountGone')}</Text>
        <Button title={t('common.back')} variant="secondary" onPress={() => router.back()} />
      </Centered>
    );
  }
  return <AccountView key={account.id} account={account} view={view} />;
}

function AccountView({ account, view }: { account: WithId<SavingsAccount>; view: SavingsView }) {
  const { t } = useI18n();
  const styles = useStyles();
  const { openGoals, ledger, money, nameOf } = view;
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
  const openMenu = useCallback(() => setOpen({ sheet: 'menu' }), []);
  const { id, name } = account;
  const options = useMemo(
    () => ({ title: name, headerRight: () => <MoreButton label={t('common.more', { name })} onPress={openMenu} /> }),
    [name, t, openMenu],
  );
  const balance = ledger.balance[id] ?? 0;
  const inGoals = ledger.inGoals[id] ?? 0;
  const free = ledger.free[id] ?? 0;
  const held = openGoals.filter((goal) => potOf(ledger, id, goal.id) !== 0);

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen options={options} />
      <ScrollView contentContainerStyle={styles.content}>
        {!account.closedAt && (
          <Hero
            label={account.personId ? t('savings.balanceBy', { name: nameOf(account.personId) }) : t('savings.balance')}
            amount={money(balance)}
            bar={<Bar value={inGoals} of={Math.max(balance, inGoals)} bad={free < 0} />}
            facts={[
              { label: t('savings.inGoals'), value: money(inGoals) },
              { label: t(free < 0 ? 'savings.missing' : 'savings.free'), value: money(Math.abs(free)), bad: free < 0 },
            ]}
          />
        )}
        {account.note && <Text style={styles.note}>{account.note}</Text>}
        {account.closedAt ? (
          <Hint>{t('savings.accountClosed')}</Hint>
        ) : (
          <>
            {free < 0 && (
              <Shortfall
                title={t('savings.whereItWent')}
                text={t('savings.shortfallHere', { amount: money(-free) })}
                onPress={() => setOpen({ sheet: 'shortfall' })}
              />
            )}
            <Button title={t('savings.updateBalances')} variant="secondary" onPress={() => setOpen({ sheet: 'update' })} />
            <RowsHeader title={t('savings.whatItIsFor')}>
              {openGoals.length > 0 && (
                <RowsAction title={t('savings.change')} onPress={() => setOpen({ sheet: 'amounts' })} />
              )}
            </RowsHeader>
            <Card>
              {held.map((goal) => (
                <Row
                  key={goal.id}
                  title={view.goalName(goal.id)}
                  leading={<GoalIcon goal={goal} />}
                  value={money(potOf(ledger, id, goal.id))}
                  trailing={<EditMark />}
                  onPress={() => setOpen({ sheet: 'amounts', focus: goal.id })}
                />
              ))}
              {free >= 0 && <Row title={t('savings.free')} value={money(free)} />}
            </Card>
          </>
        )}
        <History title={t('savings.history')} view={view} accountId={id} />
      </ScrollView>

      {open?.sheet === 'update' && <UpdateSheet onClose={close} />}
      {open?.sheet === 'amounts' && <AmountsSheet accountId={id} focus={open.focus} onClose={close} />}
      {open?.sheet === 'edit' && <AccountSheet account={account} onClose={close} />}
      {open?.sheet === 'shortfall' && (
        <ShortfallSheet
          accountId={id}
          onChangeAmounts={() => {
            close();
            afterClosing(() => setOpen({ sheet: 'amounts' }));
          }}
          onClose={close}
        />
      )}
      {open?.sheet === 'menu' && (
        <AccountMenu account={account} view={view} onEdit={() => setOpen({ sheet: 'edit' })} onClose={close} />
      )}
    </SafeAreaView>
  );
}

function AccountMenu({
  account,
  view: { householdId, ledger, money },
  onEdit,
  onClose,
}: {
  account: WithId<SavingsAccount>;
  view: SavingsView;
  onEdit: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const { id, name } = account;
  const inGoals = ledger.inGoals[id] ?? 0;
  const balance = ledger.balance[id] ?? 0;
  return (
    <MenuSheet
      title={name}
      onClose={onClose}
      actions={
        account.closedAt
          ? [{ title: t('savings.reopenAccount'), icon: 'arrow-undo-outline', onPress: () => reopenAccount(householdId, id) }]
          : [
              { title: t('savings.editAccount'), icon: 'pencil-outline', onPress: onEdit },
              {
                title: t('savings.closeAccount'),
                detail:
                  inGoals !== 0
                    ? t('savings.closeAccountBlocked', { amount: money(inGoals) })
                    : balance !== 0
                      ? t('savings.closeAccountCounts', { amount: money(balance) })
                      : t('savings.closeAccountText'),
                icon: 'archive-outline',
                disabled: inGoals !== 0,
                onPress: () => {
                  offerUndo(t('savings.closed', { name }), closeAccount(householdId, id));
                  router.back();
                },
              },
            ]
      }
    />
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.l, paddingBottom: 80 },
  muted: { fontSize: 16, color: colors.muted },
  note: { fontSize: 16, lineHeight: 23, color: colors.text, marginBottom: spacing.m },
}));
