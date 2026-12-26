import { router } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, Text } from 'react-native';
import { useI18n } from '../../i18n';
import { authErrorKey } from '../../lib/authErrors';
import { Button, Input, KeyboardAvoid, type InputRef } from '../../ui/components';
import { notify } from '../../ui/confirm';
import { signInWithLists } from '../../modules/checklists/shareApi';
import { createStyles, spacing } from '../../ui/theme';
import { registerWithEmail, VerificationEmailError } from '../auth';
import { useSession } from '../session';
import { PrivacyLink } from './PrivacyLink';
import { WaitingLink } from './WaitingLink';

const MIN_PASSWORD_LENGTH = 8;

export function RegisterScreen() {
  const { t } = useI18n();
  const styles = useStyles();
  const headerHeight = useHeaderHeight();
  const { status, refreshUser } = useSession();
  const guest = status === 'guest';
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const emailInput = useRef<InputRef>(null);
  const passwordInput = useRef<InputRef>(null);
  const complete = !!name.trim() && !!email.trim() && password.length >= MIN_PASSWORD_LENGTH;

  const onMoveFailed = () => notify(t('shareList.moveFailed'), t('shareList.moveFailedText'));

  // The root layout shows the screen for confirming the address as soon as the account exists.
  async function submit() {
    if (!complete || busy) return;
    setBusy(true);
    try {
      await signInWithLists(
        () => registerWithEmail(name, email, password),
        refreshUser,
        onMoveFailed,
      );
    } catch (error) {
      if (error instanceof VerificationEmailError) {
        notify(t('verifyEmail.notSentTitle'), t('verifyEmail.notSent'));
      } else {
        const key = authErrorKey(error);
        notify(t('register.failed'), key ? t(key) : error instanceof Error ? error.message : String(error));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoid offset={headerHeight} style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <WaitingLink />
        <Text style={styles.text}>{t('register.text')}</Text>
        <Input
          value={name}
          onChangeText={setName}
          placeholder={t('register.name')}
          accessibilityLabel={t('register.name')}
          autoCapitalize="words"
          autoComplete="given-name"
          autoCorrect={false}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => emailInput.current?.focus()}
        />
        <Input
          ref={emailInput}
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
          autoComplete="new-password"
          returnKeyType="go"
          onSubmitEditing={submit}
        />
        <Text style={styles.muted}>{t('register.passwordHint', { min: MIN_PASSWORD_LENGTH })}</Text>
        <Button title={t('register.submit')} loading={busy} disabled={!complete} onPress={submit} />
        {/* Guests of a list come here directly. With Google, it takes no form. */}
        {guest && (
          <Pressable accessibilityRole="button" disabled={busy} hitSlop={8} onPress={() => router.push('/sign-in')}>
            <Text style={styles.link}>{t('register.haveAccount')}</Text>
          </Pressable>
        )}
        <PrivacyLink />
      </ScrollView>
    </KeyboardAvoid>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { backgroundColor: colors.background },
  content: { padding: spacing.xl, gap: spacing.m },
  text: { fontSize: 16, color: colors.text, lineHeight: 22 },
  muted: { color: colors.muted },
  link: { color: colors.primary, textAlign: 'center', paddingVertical: spacing.s },
}));
