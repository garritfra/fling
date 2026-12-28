import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '../../../i18n';
import { createStyles, spacing } from '../../../ui/theme';

/** For guests without an account, who only have the list in this browser. Takes the place of the tab bar. */
export function AccountFooter() {
  const { t } = useI18n();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <Pressable
      accessibilityRole="link"
      style={({ pressed }) => [styles.footer, { paddingBottom: spacing.m + insets.bottom }, pressed && styles.pressed]}
      onPress={() => router.push('/register')}
    >
      <Text style={styles.text}>
        {t('shareList.keep')} <Text style={styles.action}>{t('register.submit')}</Text>
      </Text>
    </Pressable>
  );
}

const useStyles = createStyles((colors) => ({
  footer: {
    paddingTop: spacing.m,
    paddingHorizontal: spacing.l,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  pressed: { opacity: 0.6 },
  text: { fontSize: 14, lineHeight: 20, textAlign: 'center', color: colors.muted },
  action: { fontWeight: '600', color: colors.primary },
}));
