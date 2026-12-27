import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Platform, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '../i18n';
import { currentUndo, dismissUndo, performUndo, subscribeToUndo } from '../lib/undo';
import { createStyles, spacing } from './theme';

const DURATION_MS = 10_000;
/** Clears the tab bar and the buttons at the bottom of the screens. */
const BOTTOM = 88;

let lift = 0;
const liftListeners = new Set<() => void>();

function setLift(height: number): void {
  lift = height;
  liftListeners.forEach((listener) => listener());
}

function subscribeToLift(listener: () => void): () => void {
  liftListeners.add(listener);
  return () => liftListeners.delete(listener);
}

/**
 * For a tab with buttons above the tab bar: while it is open, the bar is shown this much higher,
 * so that it does not cover them.
 */
export function useUndoBarLift(height: number): void {
  useFocusEffect(
    useCallback(() => {
      setLift(height);
      return () => setLift(0);
    }, [height]),
  );
}

/**
 * Says what was just done and offers to undo it (`offerUndo`). Shown once above all screens. A sheet
 * covers that one, so sheets in which something can be undone show their own with `inline`.
 */
export function UndoBar({ inline = false }: { inline?: boolean }) {
  const { t } = useI18n();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const offer = useSyncExternalStore(subscribeToUndo, currentUndo);
  const lifted = useSyncExternalStore(subscribeToLift, () => lift);
  const id = offer?.id;
  const message = offer?.message;

  useEffect(() => {
    if (id === undefined || message === undefined) return;
    // Android announces the live region below, iOS needs to be told.
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let gone = false;
    const start = (duration: number) => {
      if (!gone) timer = setTimeout(() => dismissUndo(id), duration);
    };
    // People who need more time to react can set that in Android's accessibility settings.
    if (Platform.OS === 'android') {
      AccessibilityInfo.getRecommendedTimeoutMillis(DURATION_MS).then(start, () => start(DURATION_MS));
    } else {
      start(DURATION_MS);
    }
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [id, message]);

  if (!offer) return null;
  return (
    <View
      style={inline ? styles.inline : [styles.floating, { bottom: insets.bottom + BOTTOM + lifted }]}
      pointerEvents="box-none"
    >
      <View style={styles.bar} accessibilityLiveRegion="polite">
        <Text style={styles.message} numberOfLines={2}>
          {offer.message}
        </Text>
        <Pressable accessibilityRole="button" style={styles.action} onPress={() => performUndo(offer.id)}>
          <Text style={styles.actionText}>{t('undo.action')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('undo.dismiss')}
          style={styles.close}
          onPress={() => dismissUndo(offer.id)}
        >
          <Ionicons name="close" size={20} style={styles.closeIcon} />
        </Pressable>
      </View>
    </View>
  );
}

// Inverted colors, so that the bar stands out from the content below it.
const useStyles = createStyles((colors) => ({
  floating: { position: 'absolute', left: spacing.l, right: spacing.l, maxWidth: 560, marginHorizontal: 'auto' },
  inline: { marginHorizontal: spacing.l, marginBottom: spacing.m },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingLeft: spacing.l,
    borderRadius: 10,
    backgroundColor: colors.text,
    elevation: 6,
  },
  message: { flex: 1, color: colors.background, fontSize: 15, paddingVertical: spacing.s },
  action: { minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.m },
  actionText: { color: colors.onInverse, fontSize: 15, fontWeight: '700' },
  close: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  closeIcon: { color: colors.background },
}));
