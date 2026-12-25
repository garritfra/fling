import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';
import { useI18n } from '../../i18n';
import { createStyles, spacing } from '../../ui/theme';

/** Where an account is created. It only informs: using the app does not depend on agreeing to the policy. */
export function PrivacyLink() {
  const { t } = useI18n();
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="link"
      style={({ pressed }) => [styles.link, pressed && styles.pressed]}
      onPress={() => router.push('/privacy')}
    >
      <Text style={styles.text}>
        {t('privacy.question')} <Text style={styles.action}>{t('privacy.title')}</Text>
      </Text>
    </Pressable>
  );
}

const useStyles = createStyles((colors) => ({
  // Only as wide as its text, so that a tap next to it does nothing.
  link: { alignSelf: 'center', justifyContent: 'center', minHeight: 48, paddingHorizontal: spacing.m },
  pressed: { opacity: 0.6 },
  text: { fontSize: 13, color: colors.muted, textAlign: 'center' },
  action: { fontWeight: '600', textDecorationLine: 'underline' },
}));
