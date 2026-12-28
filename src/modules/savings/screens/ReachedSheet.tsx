import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import Animated, { Keyframe, ZoomIn, useReducedMotion } from 'react-native-reanimated';
import type { SavingsGoal, WithId } from '../../../../schema';
import { useI18n } from '../../../i18n';
import { Button } from '../../../ui/components';
import { Sheet } from '../../../ui/sheets';
import { createStyles, spacing } from '../../../ui/theme';
import { monthText } from '../dates';
import { restOf, targetOf } from '../ledger';
import { currentMonth } from '../outlook';
import type { SavingsView } from '../useSavings';
import { GoalIcon } from './GoalIcon';

/** Lets the sheet before it close and the bar fill up first. */
const DELAY = 700;

/**
 * The goal that was reached while looking at this screen, no matter who added the last bit. `busy`: another sheet is open.
 */
export function useReached(view: SavingsView, busy: boolean) {
  const focused = useIsFocused();
  const { openGoals, ledger, loaded } = view;
  const full = openGoals.filter((goal) => restOf(ledger, goal) === 0).map(({ id }) => id);
  const known = openGoals.map(({ id }) => id);
  const key = `${known.join()}|${full.join()}`;
  const [seen, setSeen] = useState({ key: '', known, full });
  const [reached, setReached] = useState<string>();
  const [ready, setReady] = useState(false);
  // Goals that are new and already full, or that were full before, are nothing to celebrate.
  if (loaded && key !== seen.key) {
    const next = seen.key ? full.find((id) => seen.known.includes(id) && !seen.full.includes(id)) : undefined;
    setSeen({ key, known, full });
    if (next && focused) setReached(next);
  }
  const goal = openGoals.find(({ id }) => id === reached && full.includes(id));
  const waiting = !!goal && focused && !busy;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setReady(true), DELAY);
    return () => clearTimeout(timer);
  }, [waiting]);
  const close = () => {
    setReached(undefined);
    setReady(false);
  };
  return { goal: waiting && ready ? goal : undefined, close };
}

/** A goal is full. That took a while, so it is worth more than a line at the bottom. */
export function ReachedSheet({ goal, view, onClose }: { goal: WithId<SavingsGoal>; view: SavingsView; onClose: () => void }) {
  const { t, language } = useI18n();
  const styles = useStyles();
  const still = useReducedMotion();
  const { ledger, now, whole } = view;
  const amount = whole(targetOf(ledger, goal) ?? 0);
  const since = currentMonth(goal.createdAt.toMillis());
  const given = Object.entries(ledger.given[goal.id] ?? {}).filter(([, part]) => part > 0);
  return (
    <Sheet title={goal.name} onClose={onClose} footer={<Button title={t('savings.reachedDone')} onPress={onClose} />}>
      <View style={styles.content}>
        <View>
          {!still && <Confetti />}
          <Animated.View entering={still ? undefined : ZoomIn.springify().damping(9).delay(150)}>
            <GoalIcon goal={goal} large />
          </Animated.View>
        </View>
        <Text style={styles.title}>{t(goal.reserve ? 'savings.reachedAgain' : 'savings.reachedTitle')}</Text>
        <Text style={styles.text}>
          {since === currentMonth(now) || goal.reserve
            ? t('savings.reachedText', { amount })
            : t('savings.reachedSince', { amount, date: monthText(since, language) })}
        </Text>
        {given.length > 1 && (
          <Text style={styles.text}>{given.map(([id, part]) => `${view.nameOf(id)} ${whole(part)}`).join(' · ')}</Text>
        )}
      </View>
    </Sheet>
  );
}

const PIECES = 14;
const burst = Array.from({ length: PIECES }, (_, index) => {
  const angle = (index / PIECES) * 2 * Math.PI;
  const distance = index % 2 === 0 ? 105 : 75;
  const to = { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance * 0.8 };
  return new Keyframe({
    0: { opacity: 0, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 0.4 }] },
    30: { opacity: 1, transform: [{ translateX: to.x * 0.7 }, { translateY: to.y * 0.7 }, { scale: 1 }] },
    100: { opacity: 0, transform: [{ translateX: to.x }, { translateY: to.y + 24 }, { scale: 0.6 }] },
  })
    .duration(1300)
    .delay(250);
});

/** Flies out from behind the icon once and is gone. Not shown if someone prefers less motion. */
function Confetti() {
  const styles = useStyles();
  return (
    <View style={styles.confetti} pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" aria-hidden>
      {burst.map((flight, index) => (
        <Animated.View key={index} entering={flight} style={[styles.piece, index % 3 === 0 && styles.pieceSmall]} />
      ))}
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  content: { alignItems: 'center', gap: spacing.s, paddingVertical: spacing.l },
  confetti: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
  // Where it ends up: gone.
  piece: { position: 'absolute', width: 10, height: 10, borderRadius: 3, backgroundColor: colors.primary, opacity: 0 },
  pieceSmall: { width: 7, height: 7, borderRadius: 4 },
  title: { fontSize: 24, fontWeight: '700', color: colors.text, textAlign: 'center', marginTop: spacing.m },
  text: { fontSize: 16, lineHeight: 23, color: colors.muted, textAlign: 'center' },
}));
