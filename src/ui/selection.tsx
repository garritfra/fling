import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useLayoutEffect, useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import { BackHandler, Platform, Pressable, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '../i18n';
import { allSelected, hiddenCount, pruned, toggled, toggledAll, type Selected } from '../lib/selection';
import { sidebarStyle, useLayout } from './layout';
import { createStyles, spacing, useColors } from './theme';

export interface Selection {
  /** `null` while nothing is being selected. An empty selection is still a selection. */
  ids: Selected | null;
  active: boolean;
  start: (id?: string) => void;
  toggle: (id: string) => void;
  toggleAll: (visible: readonly string[]) => void;
  stop: () => void;
}

/**
 * Selecting several things, the same everywhere: started by a "Select" button or a long press, ended
 * by the cross, Android's back button or Escape in the browser. `existing` drops what someone else has deleted meanwhile;
 * leave it `undefined` while loading.
 */
export function useSelection(existing: ReadonlySet<string> | undefined): Selection {
  const [stored, setStored] = useState<Selected | null>(null);
  const ids = useMemo(() => (stored && existing ? pruned(stored, existing) : stored), [stored, existing]);
  const active = ids !== null;

  const start = useCallback((id?: string) => setStored((current) => current ?? (id === undefined ? [] : [id])), []);
  const toggle = useCallback((id: string) => setStored((current) => toggled(current ?? [], id)), []);
  const toggleAll = useCallback((visible: readonly string[]) => setStored((current) => toggledAll(current ?? [], visible)), []);
  const stop = useCallback(() => setStored(null), []);

  useFocusEffect(
    useCallback(() => {
      if (!active) return;
      if (Platform.OS === 'web') {
        const onKeyDown = ({ key }: KeyboardEvent) => {
          // With a sheet or a question open, Escape is meant for that one.
          if (key === 'Escape' && !document.querySelector('[aria-modal="true"]')) stop();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
      }
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        stop();
        return true;
      });
      return () => subscription.remove();
    }, [active, stop]),
  );

  return useMemo(() => ({ ids, active, start, toggle, toggleAll, stop }), [ids, active, start, toggle, toggleAll, stop]);
}

/**
 * On a tab, or on a screen inside of one: the actions take the place of the tab bar, so that there are never two bars at
 * the bottom. A sidebar stays.
 */
export function useHiddenTabBar(hidden: boolean): void {
  const navigation = useNavigation();
  const { wide } = useLayout();
  useLayoutEffect(() => {
    const tab = navigation.getState()?.type === 'tab' ? navigation : navigation.getParent();
    const shown = wide ? sidebarStyle : undefined;
    tab?.setOptions({ tabBarStyle: hidden && !wide ? { display: 'none' } : shown });
    // A list can disappear while something is selected.
    return () => tab?.setOptions({ tabBarStyle: shown });
  }, [navigation, hidden, wide]);
}

/** Visible way into the selection, a long press alone would be easy to miss. */
export function SelectButton({ onPress }: { onPress: () => void }) {
  const { t } = useI18n();
  const styles = useStyles();
  return (
    <Pressable style={styles.select} accessibilityRole="button" onPress={onPress}>
      <Text style={styles.selectText}>{t('select.start')}</Text>
    </Pressable>
  );
}

/** Takes the place of the screen's title while selecting. */
export function SelectionHeader({ selection, visible }: { selection: Selection; visible: readonly string[] }) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const ids = selection.ids ?? [];
  const hidden = hiddenCount(ids, visible);
  const all = allSelected(ids, visible);
  return (
    <View style={styles.header}>
      <Pressable style={styles.icon} accessibilityRole="button" accessibilityLabel={t('select.stop')} onPress={selection.stop}>
        <Ionicons name="close" size={26} color={colors.text} />
      </Pressable>
      <View style={styles.titles} accessibilityLiveRegion="polite">
        <Text style={styles.title}>{ids.length > 0 ? t('select.count', { count: ids.length }) : t('select.title')}</Text>
        {hidden > 0 && <Text style={styles.hidden}>{t('select.hidden', { count: hidden })}</Text>}
      </View>
      {visible.length > 0 && (
        <Pressable style={styles.select} accessibilityRole="button" onPress={() => selection.toggleAll(visible)}>
          <Text style={styles.selectText}>{all ? t('select.none') : t('select.all')}</Text>
        </Pressable>
      )}
    </View>
  );
}

export interface SelectionAction {
  title: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  danger?: boolean;
  disabled?: boolean;
  onPress: () => void;
}

/** What can be done with the selection. Labelled, because icons alone would have to be guessed. */
export function SelectionActions({ actions, inset = true }: { actions: SelectionAction[]; inset?: boolean }) {
  const colors = useColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.actions, { paddingBottom: spacing.xs + (inset ? insets.bottom : 0) }]}>
      {actions.map((action) => {
        const color = action.danger ? colors.danger : colors.primary;
        return (
          <Pressable
            key={action.title}
            accessibilityRole="button"
            accessibilityState={{ disabled: action.disabled }}
            disabled={action.disabled}
            style={({ pressed }) => [styles.action, (pressed || action.disabled) && styles.faded]}
            onPress={action.onPress}
          >
            <Ionicons name={action.icon} size={24} color={color} />
            <Text style={[styles.actionText, { color }]} numberOfLines={1}>
              {action.title}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The mark in front of a row that can be selected. */
export function SelectionMark({ selected }: { selected: boolean }) {
  const colors = useColors();
  return (
    <Ionicons name={selected ? 'checkbox' : 'square-outline'} size={26} color={selected ? colors.primary : colors.muted} />
  );
}

/**
 * What cannot be used while selecting. It fades instead of disappearing, so that the rows below stay
 * under the finger that started the selection with a long press.
 */
export function Inert({ when, children, style }: { when: boolean; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const styles = useStyles();
  return (
    <View
      style={[style, when && styles.faded]}
      pointerEvents={when ? 'none' : 'auto'}
      accessibilityElementsHidden={when}
      importantForAccessibility={when ? 'no-hide-descendants' : 'auto'}
    >
      {children}
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  select: { minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.s },
  selectText: { fontSize: 16, fontWeight: '600', color: colors.primary },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 48, flex: 1 },
  icon: { width: 48, height: 48, marginLeft: -spacing.m, alignItems: 'center', justifyContent: 'center' },
  titles: { flex: 1 },
  title: { fontSize: 20, fontWeight: '700', color: colors.text },
  hidden: { fontSize: 13, color: colors.muted },
  actions: {
    flexDirection: 'row',
    paddingTop: spacing.xs,
    paddingHorizontal: spacing.s,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  // As wide as its text needs, so that a long one is not cut off next to short ones.
  action: { flexGrow: 1, flexShrink: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 2 },
  faded: { opacity: 0.4 },
  actionText: { fontSize: 12, fontWeight: '600' },
}));
