import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FeedbackLink } from '../../../core/screens/FeedbackLink';
import { useReadySession } from '../../../core/session';
import { useI18n } from '../../../i18n';
import { Button, Card, Chip, Row } from '../../../ui/components';
import { useLayout } from '../../../ui/layout';
import { afterClosing } from '../../../ui/sheets';
import { createStyles, spacing } from '../../../ui/theme';
import { dayText } from '../dates';
import { byOwner, useSavings, type SavingsView } from '../useSavings';
import { AccountSheet } from './AccountSheet';
import { AmountsSheet } from './AmountsSheet';
import { GoalSheet } from './GoalSheet';
import { History } from './History';
import { AccountRow, Bar, GoalRow, Group, Hero, Shortfall } from './parts';
import { ShortfallSheet } from './ShortfallSheet';
import { UpdateSheet } from './UpdateSheet';

/** After this, the balances probably no longer fit: a month and a few days. */
const OUTDATED = 35 * 24 * 60 * 60 * 1000;

type Open = 'goal' | 'account' | 'update' | { shortfall: string } | { amounts: string };

export const openGoal = (id: string) => router.push({ pathname: '/savings-goal/[id]', params: { id } });
const openAccount = (id: string) => router.push({ pathname: '/savings-account/[id]', params: { id } });

/** What is free, how far every goal is and where the money is. */
export function SavingsScreen() {
  const { t } = useI18n();
  const styles = useStyles();
  const { split } = useLayout();
  const { households, household } = useReadySession();
  const view = useSavings();
  const [shown, setShown] = useState<'goals' | 'accounts'>('goals');
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
  const { openAccounts, savings, loaded } = view;
  const empty = savings.accounts.length === 0;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={[styles.content, split && styles.contentSplit]}>
        <Text style={styles.title} accessibilityRole="header">
          {t('module.savings')}
        </Text>
        {households.length > 1 && <Text style={styles.household}>{household.name}</Text>}
        {loaded && empty && (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{t('savings.emptyTitle')}</Text>
            <Text style={styles.emptyText}>{t('savings.emptyText')}</Text>
            <Button title={t('savings.newAccount')} onPress={() => setOpen('account')} />
          </View>
        )}
        {loaded && !empty && (
          <>
            <Summary view={view} onOpen={setOpen} />
            {split ? (
              <View style={styles.columns}>
                <View style={styles.column}>
                  <Text style={styles.columnTitle}>{t('savings.whatFor')}</Text>
                  <Goals view={view} onNew={() => setOpen('goal')} />
                </View>
                <View style={styles.column}>
                  <Text style={styles.columnTitle}>{t('savings.where')}</Text>
                  <Accounts view={view} onNew={() => setOpen('account')} />
                </View>
              </View>
            ) : (
              <>
                <View style={styles.switcher} accessibilityRole="radiogroup" accessibilityLabel={t('savings.view')}>
                  <Chip radio label={t('savings.whatFor')} selected={shown === 'goals'} onPress={() => setShown('goals')} />
                  <Chip radio label={t('savings.where')} selected={shown === 'accounts'} onPress={() => setShown('accounts')} />
                </View>
                {shown === 'goals' ? (
                  <Goals view={view} onNew={() => setOpen('goal')} />
                ) : (
                  <Accounts view={view} onNew={() => setOpen('account')} />
                )}
              </>
            )}
            <History title={t('savings.lately')} view={view} limit={3} />
          </>
        )}
        <FeedbackLink />
      </ScrollView>

      {open === 'goal' && <GoalSheet onClose={close} />}
      {open === 'account' && <AccountSheet onClose={close} />}
      {open === 'update' && openAccounts.length > 0 && <UpdateSheet onClose={close} />}
      {typeof open === 'object' && open && 'shortfall' in open && (
        <ShortfallSheet
          accountId={open.shortfall}
          onChangeAmounts={() => {
            const amounts = open.shortfall;
            close();
            afterClosing(() => setOpen({ amounts }));
          }}
          onClose={close}
        />
      )}
      {typeof open === 'object' && open && 'amounts' in open && <AmountsSheet accountId={open.amounts} onClose={close} />}
    </SafeAreaView>
  );
}

function Summary({ view, onOpen }: { view: SavingsView; onOpen: (open: Open) => void }) {
  const { t, language } = useI18n();
  const styles = useStyles();
  const { ledger, openAccounts, now, whole, money } = view;
  const { balance, inGoals, free } = ledger.totals;
  const outdated = ledger.checkedAt !== undefined && now - ledger.checkedAt > OUTDATED;
  const short = openAccounts.filter(({ id }) => ledger.free[id] < 0);
  return (
    <>
      <Hero
        label={t(free < 0 ? 'savings.missing' : 'savings.free')}
        amount={whole(Math.abs(free))}
        bad={free < 0}
        bar={<Bar value={inGoals} of={Math.max(balance, inGoals)} bad={free < 0} />}
        facts={[
          { label: t('savings.inGoals'), value: whole(inGoals) },
          { label: t('savings.total'), value: whole(balance) },
        ]}
      />
      {short.map(({ id }) => (
        <Shortfall
          key={id}
          title={t('savings.amountMissing', { amount: money(-ledger.free[id]) })}
          text={t('savings.shortfallText', { name: view.accountName(id) })}
          onPress={() => onOpen({ shortfall: id })}
        />
      ))}
      {openAccounts.length > 0 && (
        <View style={styles.update}>
          <Text style={[styles.updateText, outdated && styles.outdated]}>
            {ledger.checkedAt !== undefined && t('savings.balancesFrom', { date: dayText(ledger.checkedAt, now, language) })}
          </Text>
          {outdated ? (
            <Button title={t('savings.update')} onPress={() => onOpen('update')} />
          ) : (
            <Pressable
              style={({ pressed }) => [styles.link, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={t('savings.updateBalances')}
              onPress={() => onOpen('update')}
            >
              <Text style={styles.linkText}>{t('savings.update')}</Text>
            </Pressable>
          )}
        </View>
      )}
    </>
  );
}

function Goals({ view, onNew }: { view: SavingsView; onNew: () => void }) {
  const { t } = useI18n();
  const styles = useStyles();
  const { openGoals, savings } = view;
  const groups = byOwner(openGoals, view);
  return (
    <>
      {groups.map((group) => (
        <Group key={group.key} title={group.title}>
          <Card>
            {group.things.map((goal) => (
              <GoalRow key={goal.id} goal={goal} view={view} onPress={() => openGoal(goal.id)} />
            ))}
          </Card>
        </Group>
      ))}
      <View style={styles.apart}>
        <Card>
          <Row
            title={t('savings.newGoal')}
            detail={openGoals.length === 0 ? t('savings.newGoalText') : undefined}
            icon="add"
            tone="accent"
            onPress={onNew}
          />
        </Card>
      </View>
      <Closed things={savings.goals.filter((goal) => goal.closedAt)} title="savings.closedGoals" onPress={openGoal} />
    </>
  );
}

function Accounts({ view, onNew }: { view: SavingsView; onNew: () => void }) {
  const { t } = useI18n();
  const styles = useStyles();
  const { openAccounts, savings } = view;
  return (
    <>
      {byOwner(openAccounts, view).map((group) => (
        <Group key={group.key} title={group.title}>
          <Card>
            {group.things.map((account) => (
              <AccountRow key={account.id} account={account} view={view} onPress={() => openAccount(account.id)} />
            ))}
          </Card>
        </Group>
      ))}
      <View style={styles.apart}>
        <Card>
          <Row title={t('savings.newAccount')} icon="add" tone="accent" onPress={onNew} />
        </Card>
      </View>
      <Closed
        things={savings.accounts.filter((account) => account.closedAt)}
        title="savings.closedAccounts"
        onPress={openAccount}
      />
    </>
  );
}

/** Out of the way, but still there with their history. */
function Closed({
  things,
  title,
  onPress,
}: {
  things: { id: string; name: string }[];
  title: 'savings.closedGoals' | 'savings.closedAccounts';
  onPress: (id: string) => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  if (things.length === 0) return null;
  return (
    <View style={styles.apart}>
      <Card>
        {!open && <Row title={t(title, { count: things.length })} icon="archive-outline" onPress={() => setOpen(true)} />}
        {open && things.map(({ id, name }) => <Row key={id} title={name} icon="archive-outline" chevron onPress={() => onPress(id)} />)}
      </Card>
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.l, paddingBottom: 80 },
  contentSplit: { width: '100%', maxWidth: 1080, alignSelf: 'center' },
  title: { fontSize: 28, fontWeight: '700', color: colors.text, marginBottom: spacing.m },
  household: { fontSize: 15, color: colors.muted, marginTop: -spacing.s, marginBottom: spacing.m },
  empty: { gap: spacing.m, paddingVertical: spacing.xl },
  emptyTitle: { fontSize: 20, fontWeight: '600', color: colors.text },
  emptyText: { fontSize: 16, lineHeight: 23, color: colors.muted },
  update: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.m, minHeight: 48 },
  updateText: { flexShrink: 1, fontSize: 15, color: colors.muted },
  outdated: { color: colors.text, fontWeight: '600' },
  link: { minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.s, marginRight: -spacing.s },
  linkText: { fontSize: 15, fontWeight: '600', color: colors.primary },
  pressed: { opacity: 0.6 },
  switcher: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.s },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xl, marginTop: spacing.m },
  column: { flex: 1 },
  columnTitle: { fontSize: 20, fontWeight: '600', color: colors.text },
  apart: { marginTop: spacing.l },
}));
