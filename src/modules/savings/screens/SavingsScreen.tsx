import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FeedbackLink } from '../../../core/screens/FeedbackLink';
import { useReadySession } from '../../../core/session';
import { useI18n } from '../../../i18n';
import { Button, Card, Chip, Row } from '../../../ui/components';
import { useLayout } from '../../../ui/layout';
import { afterClosing } from '../../../ui/sheets';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { byUrgency } from '../ledger';
import { timeline } from '../outlook';
import { byOwner, useSavings, type SavingsView } from '../useSavings';
import { AccountSheet } from './AccountSheet';
import { AmountsSheet } from './AmountsSheet';
import { GoalSheet } from './GoalSheet';
import { History } from './History';
import { MonthCard } from './MonthCard';
import { MonthChart } from './MonthChart';
import { AccountRow, Bar, GoalRow, Group, Hero, Shortfall } from './parts';
import { ReachedSheet, useReached } from './ReachedSheet';
import { ShareOutSheet } from './ShareOutSheet';
import { ShortfallSheet } from './ShortfallSheet';
import { UpdateSheet } from './UpdateSheet';

type Open = 'goal' | 'account' | 'update' | 'share' | { shortfall: string } | { amounts: string };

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
  const reached = useReached(view, open !== null);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={[styles.content, split && styles.contentSplit]}>
        <Text style={styles.title} accessibilityRole="header">
          {t('module.savings')}
        </Text>
        {households.length > 1 && <Text style={styles.household}>{household.name}</Text>}
        {loaded && empty && (
          <Start onNew={() => setOpen('account')} />
        )}
        {loaded && !empty && (
          <>
            <Summary view={view} onOpen={setOpen} />
            {split ? (
              <View style={styles.columns}>
                <View style={styles.column}>
                  <Text style={styles.columnTitle}>{t('savings.goals')}</Text>
                  <Goals view={view} onNew={() => setOpen('goal')} />
                </View>
                <View style={styles.column}>
                  <Text style={styles.columnTitle}>{t('savings.accounts')}</Text>
                  <Accounts view={view} onNew={() => setOpen('account')} />
                </View>
              </View>
            ) : (
              <>
                <View style={styles.switcher} accessibilityRole="radiogroup" accessibilityLabel={t('savings.view')}>
                  <Chip radio label={t('savings.goals')} selected={shown === 'goals'} onPress={() => setShown('goals')} />
                  <Chip radio label={t('savings.accounts')} selected={shown === 'accounts'} onPress={() => setShown('accounts')} />
                </View>
                {shown === 'goals' ? (
                  <Goals view={view} onNew={() => setOpen('goal')} />
                ) : (
                  <Accounts view={view} onNew={() => setOpen('account')} />
                )}
              </>
            )}
            <Months view={view} />
            <History title={t('savings.lately')} view={view} limit={3} />
          </>
        )}
        <FeedbackLink />
      </ScrollView>

      {open === 'goal' && <GoalSheet onClose={close} />}
      {open === 'account' && <AccountSheet onClose={close} />}
      {open === 'update' && openAccounts.length > 0 && <UpdateSheet onClose={close} />}
      {open === 'share' && <ShareOutSheet onClose={close} />}
      {reached.goal && <ReachedSheet goal={reached.goal} view={view} onClose={reached.close} />}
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

/** What the module is about, before there is anything to show. */
function Start({ onNew }: { onNew: () => void }) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const steps = [
    ['wallet-outline', 'savings.startAccounts', 'savings.startAccountsText'],
    ['flag-outline', 'savings.startGoals', 'savings.startGoalsText'],
    ['refresh-outline', 'savings.startMonth', 'savings.startMonthText'],
  ] as const;
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyTitle}>{t('savings.emptyTitle')}</Text>
      {steps.map(([icon, title, text]) => (
        <View key={title} style={styles.step}>
          <View style={styles.stepIcon}>
            <Ionicons name={icon} size={22} color={colors.primary} />
          </View>
          <View style={styles.stepText}>
            <Text style={styles.stepTitle}>{t(title)}</Text>
            <Text style={styles.emptyText}>{t(text)}</Text>
          </View>
        </View>
      ))}
      <Button title={t('savings.addFirstAccount')} onPress={onNew} />
    </View>
  );
}

function Summary({ view, onOpen }: { view: SavingsView; onOpen: (open: Open) => void }) {
  const { t } = useI18n();
  const styles = useStyles();
  const { split } = useLayout();
  const { ledger, openAccounts, whole, money, nameOf } = view;
  const { balance, inGoals, free } = ledger.totals;
  const short = openAccounts.filter(({ id }) => ledger.free[id] < 0);
  const owners = byOwner(openAccounts, view);
  const hero = (
    <Hero
      label={t(free < 0 ? 'savings.missing' : 'savings.free')}
      amount={whole(Math.abs(free))}
      detail={
        // Whether something is affordable depends on whose money is free.
        owners.length > 1 && (
          <View style={styles.owners}>
            {owners.map(({ key, things }) => (
              <Text key={key} style={styles.owner}>
                {nameOf(key || undefined)}{' '}
                <Text style={styles.ownerAmount}>{whole(things.reduce((sum, { id }) => sum + ledger.free[id], 0))}</Text>
              </Text>
            ))}
          </View>
        )
      }
      bad={free < 0}
      bar={<Bar value={inGoals} of={Math.max(balance, inGoals)} bad={free < 0} />}
      facts={[
        { label: t('savings.inGoals'), value: whole(inGoals) },
        { label: t('savings.total'), value: whole(balance) },
      ]}
    />
  );
  const shortfalls = short.map(({ id }) => (
    <Shortfall
      key={id}
      title={t('savings.amountMissing', { amount: money(-ledger.free[id]) })}
      text={t('savings.shortfallText', { name: view.accountName(id) })}
      onPress={() => onOpen({ shortfall: id })}
    />
  ));
  const month = openAccounts.length > 0 && (
    <MonthCard view={view} onShareOut={() => onOpen('share')} onUpdate={() => onOpen('update')} />
  );
  if (!split) {
    return (
      <>
        {hero}
        {shortfalls}
        {month}
      </>
    );
  }
  return (
    <View style={styles.summary}>
      <View style={styles.column}>
        {hero}
        {shortfalls}
      </View>
      <View style={styles.column}>{month}</View>
    </View>
  );
}

/** How the savings developed. */
function Months({ view }: { view: SavingsView }) {
  const { t } = useI18n();
  const { savings, now, whole } = view;
  const months = useMemo(() => timeline(savings, now), [savings, now]);
  return (
    <MonthChart
      title={t('savings.months')}
      months={months.map(({ month, inGoals, free }) => ({
        month,
        value: inGoals,
        more: free,
        text: t('savings.monthText', { inGoals: whole(inGoals), free: whole(free) }),
      }))}
      legend={[t('savings.inGoals'), t('savings.free')]}
    />
  );
}

function Goals({ view, onNew }: { view: SavingsView; onNew: () => void }) {
  const { t } = useI18n();
  const styles = useStyles();
  const { openGoals, savings, ledger } = view;
  const groups = byOwner(byUrgency(openGoals, ledger), view);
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
  empty: { gap: spacing.l, paddingVertical: spacing.m },
  emptyTitle: { fontSize: 20, fontWeight: '600', color: colors.text },
  emptyText: { fontSize: 16, lineHeight: 23, color: colors.muted },
  step: { flexDirection: 'row', gap: spacing.m },
  stepIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  stepText: { flex: 1 },
  stepTitle: { fontSize: 17, fontWeight: '600', color: colors.text },
  owners: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.m, rowGap: spacing.xs, marginBottom: spacing.m },
  owner: { fontSize: 14, color: colors.muted },
  ownerAmount: { fontWeight: '600', color: colors.text },
  switcher: { flexDirection: 'row', gap: spacing.s, marginTop: spacing.s },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xl, marginTop: spacing.m },
  summary: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xl },
  column: { flex: 1 },
  columnTitle: { fontSize: 20, fontWeight: '600', color: colors.text },
  apart: { marginTop: spacing.l },
}));
