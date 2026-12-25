import { useEffect, useState } from 'react';
import { AppState, Pressable, ScrollView, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useI18n } from '../../i18n';
import { authErrorKey } from '../../lib/authErrors';
import { needsEmailVerification } from '../../lib/emailVerification';
import { Button } from '../../ui/components';
import { Alert } from '../../ui/messages';
import { createStyles, spacing } from '../../ui/theme';
import { sendVerificationEmail, signOut } from '../auth';
import { useSession } from '../session';
import { WaitingLink } from './WaitingLink';

/** After registering: the app opens once the user has followed the link in the confirmation email. */
export function VerifyEmailScreen() {
  const { t } = useI18n();
  const styles = useStyles();
  const { user, refreshUser } = useSession();
  const [busy, setBusy] = useState<'check' | 'send' | 'signOut' | null>(null);

  // The link opens in the browser or on another device, so look again whenever the app is opened.
  useEffect(() => {
    const refresh = () => {
      refreshUser().catch((error) => console.warn('Could not check the email address', error));
    };
    refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => subscription.remove();
  }, [refreshUser]);

  async function run(action: 'check' | 'send' | 'signOut', task: () => Promise<void>) {
    setBusy(action);
    try {
      await task();
    } catch (error) {
      const tooMany = (error as { code?: string }).code === 'auth/too-many-requests';
      const key = tooMany ? 'verifyEmail.tooManyRequests' : authErrorKey(error);
      Alert.alert(t('verifyEmail.failed'), key ? t(key) : error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  }

  // The root layout leaves this screen on its own once the address is confirmed.
  async function check() {
    const current = await refreshUser();
    if (current && needsEmailVerification(current)) {
      Alert.alert(t('verifyEmail.notYetTitle'), t('verifyEmail.notYet'));
    }
  }

  async function send() {
    if (!user) return;
    await sendVerificationEmail(user);
    Alert.alert(t('verifyEmail.sentTitle'), t('verifyEmail.sent', { email: user.email ?? '' }));
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <WaitingLink />
        <Text style={styles.title}>{t('verifyEmail.title')}</Text>
        <Text style={styles.text}>{t('verifyEmail.text', { email: user?.email ?? '' })}</Text>
        <Button
          title={t('verifyEmail.check')}
          loading={busy === 'check'}
          disabled={!!busy}
          onPress={() => run('check', check)}
        />
        <Button
          title={t('verifyEmail.send')}
          variant="secondary"
          loading={busy === 'send'}
          disabled={!!busy}
          onPress={() => run('send', send)}
        />
        <Pressable accessibilityRole="button" disabled={!!busy} hitSlop={8} onPress={() => run('signOut', signOut)}>
          <Text style={styles.link}>{t('verifyEmail.otherAccount')}</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.m },
  title: { fontSize: 24, fontWeight: '700', color: colors.text },
  text: { fontSize: 16, color: colors.text, lineHeight: 22, marginBottom: spacing.m },
  link: { color: colors.primary, textAlign: 'center', paddingVertical: spacing.s },
}));
