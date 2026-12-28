import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Image, Linking, Platform, Pressable, ScrollView, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useI18n } from '../../i18n';
import { authErrorKey } from '../../lib/authErrors';
import { Button, Input, KeyboardAvoid, type InputRef } from '../../ui/components';
import { notify } from '../../ui/confirm';
import { signInWithLists } from '../../modules/checklists/shareApi';
import { createStyles, spacing, useColors } from '../../ui/theme';
import { resetPassword, signInWithEmail, signInWithGoogle } from '../auth';
import { useSession } from '../session';
import { webOrigin } from '../webOrigin';
import { PrivacyLink } from './PrivacyLink';
import { WaitingLink } from './WaitingLink';

export function SignInScreen() {
  const { t } = useI18n();
  const styles = useStyles();
  const colors = useColors();
  const { refreshUser } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'google' | 'email' | 'reset' | null>(null);
  const passwordInput = useRef<InputRef>(null);
  const canSignIn = !!email.trim() && !!password;

  async function run(action: 'google' | 'email', signIn: () => Promise<unknown>) {
    setBusy(action);
    try {
      await signInWithLists(signIn, refreshUser, () => notify(t('shareList.moveFailed'), t('shareList.moveFailedText')));
    } catch (error) {
      const key = authErrorKey(error);
      notify(t('signIn.failed'), key ? t(key) : error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  }

  const submitEmail = () => {
    if (canSignIn && !busy) run('email', () => signInWithEmail(email, password));
  };

  async function reset() {
    const address = email.trim();
    if (!address) {
      notify(t('signIn.resetTitle'), t('signIn.enterEmail'));
      return;
    }
    setBusy('reset');
    try {
      await resetPassword(address);
      notify(t('signIn.resetTitle'), t('signIn.resetSent', { email: address }));
    } catch (error) {
      notify(t('signIn.resetTitle'), t(authErrorKey(error) ?? 'signIn.resetFailed'));
    } finally {
      setBusy(null);
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoid>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Image source={require('../../../assets/images/mark.png')} style={styles.mark} alt="" />
          <Image
            source={require('../../../assets/images/wordmark.png')}
            style={styles.wordmark}
            tintColor={colors.primary}
            alt="Pudding"
          />
          <Text style={styles.subtitle}>{t('signIn.subtitle')}</Text>
          <WaitingLink signIn />
          <Button
            title={t('signIn.google')}
            loading={busy === 'google'}
            disabled={!!busy}
            onPress={() => run('google', signInWithGoogle)}
          />
          <Text style={styles.or}>{t('signIn.or')}</Text>
          <Input
            value={email}
            onChangeText={setEmail}
            placeholder={t('signIn.email')}
            accessibilityLabel={t('signIn.email')}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => passwordInput.current?.focus()}
          />
          <Input
            ref={passwordInput}
            value={password}
            onChangeText={setPassword}
            placeholder={t('signIn.password')}
            accessibilityLabel={t('signIn.password')}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="current-password"
            returnKeyType="go"
            onSubmitEditing={submitEmail}
          />
          <Button
            title={t('signIn.withEmail')}
            variant="secondary"
            loading={busy === 'email'}
            disabled={!canSignIn || !!busy}
            onPress={submitEmail}
          />
          <Pressable accessibilityRole="button" disabled={!!busy} hitSlop={8} onPress={reset}>
            <Text style={styles.link}>{t('signIn.forgot')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={!!busy} hitSlop={8} onPress={() => router.push('/register')}>
            <Text style={styles.link}>{t('signIn.register')}</Text>
          </Pressable>
          {/* Whoever has installed the app knows, but anyone can come across the web app. */}
          {Platform.OS === 'web' && (
            <Pressable accessibilityRole="link" hitSlop={8} onPress={() => void Linking.openURL(`${webOrigin}/about`)}>
              <Text style={styles.link}>{t('signIn.about')}</Text>
            </Pressable>
          )}
          <PrivacyLink />
        </ScrollView>
      </KeyboardAvoid>
    </SafeAreaView>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.m },
  mark: { width: 132, height: 126.5, alignSelf: 'center' },
  wordmark: { width: 239, height: 64, alignSelf: 'center' },
  subtitle: { fontSize: 16, color: colors.muted, textAlign: 'center', marginBottom: spacing.m },
  or: { color: colors.muted, textAlign: 'center', marginTop: spacing.m },
  link: { color: colors.primary, textAlign: 'center', paddingVertical: spacing.s },
}));
