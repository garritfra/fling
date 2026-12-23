import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usesEmulator } from '../core/firebase';
import { useI18n } from '../i18n';
import { createStyles, spacing } from './theme';

/** Shown above all screens while the app talks to the local Firebase emulators, so that it is not mistaken for real data. */
export function EmulatorBadge() {
  const { t } = useI18n();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  if (!usesEmulator) return null;
  return (
    <View style={[styles.floating, { top: insets.top + spacing.xs }]} pointerEvents="none">
      <Text style={styles.badge}>{t('dev.emulator')}</Text>
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  floating: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  badge: {
    overflow: 'hidden',
    paddingHorizontal: spacing.s,
    paddingVertical: 2,
    borderRadius: 10,
    backgroundColor: colors.danger,
    color: colors.background,
    fontSize: 11,
    fontWeight: '700',
  },
}));
