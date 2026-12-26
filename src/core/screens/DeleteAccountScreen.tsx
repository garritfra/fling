import { useHeaderHeight } from 'expo-router/react-navigation';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useI18n } from '../../i18n';
import { deleteLegacyData } from '../../legacy/api';
import { authErrorKey } from '../../lib/authErrors';
import { leaveSharedLists } from '../../modules/checklists/shareApi';
import { Button, Input, KeyboardAvoid } from '../../ui/components';
import { confirm, notify } from '../../ui/confirm';
import { showToast } from '../../ui/messages';
import { createStyles, spacing } from '../../ui/theme';
import { deleteAccount, IncompleteDeletionError } from '../account';
import { needsPassword } from '../auth';
import { useReadySession } from '../session';

export function DeleteAccountScreen() {
  const { t } = useI18n();
  const styles = useStyles();
  const headerHeight = useHeaderHeight();
  const { user, households } = useReadySession();
  const [password, setPassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const withPassword = needsPassword(user);
  const deleted = households.filter((h) => h.memberUids.length === 1);
  const left = households.filter((h) => h.memberUids.length > 1);

  // The root layout shows the sign-in screen as soon as the account is gone.
  async function submit() {
    setDeleting(true);
    try {
      const done = await deleteAccount(user, password, async (uid) => {
        await deleteLegacyData(uid);
        await leaveSharedLists(uid);
      });
      if (done) showToast(t('account.deleted'), true);
    } catch (error) {
      const key = error instanceof IncompleteDeletionError ? 'account.deleteIncomplete' : authErrorKey(error);
      notify(t('account.deleteFailed'), key ? t(key) : error instanceof Error ? error.message : String(error));
    } finally {
      setDeleting(false);
    }
  }

  function confirmDelete() {
    confirm({ title: t('account.deleteTitle'), text: t('account.deleteText'), action: t('account.delete'), onConfirm: submit });
  }

  const group = (title: string, names: string[]) =>
    names.length > 0 && (
      <View style={styles.group}>
        <Text style={styles.text}>{title}</Text>
        {names.map((name, index) => (
          <Text key={index} style={styles.name}>
            {name}
          </Text>
        ))}
      </View>
    );

  return (
    <KeyboardAvoid offset={headerHeight} style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.text}>{t('account.deleteText')}</Text>
        {group(t('account.deletesHouseholds'), deleted.map((h) => h.name))}
        {group(t('account.leavesHouseholds'), left.map((h) => h.name))}
        <Text style={styles.text}>{t('account.deletesLegacy')}</Text>
        <Text style={styles.muted}>{t(withPassword ? 'account.confirmPassword' : 'account.confirmGoogle')}</Text>
        {withPassword && (
          <Input
            value={password}
            onChangeText={setPassword}
            placeholder={t('signIn.password')}
            accessibilityLabel={t('signIn.password')}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="current-password"
          />
        )}
        <Button
          title={t('account.delete')}
          variant="danger"
          loading={deleting}
          disabled={withPassword && !password}
          onPress={confirmDelete}
        />
      </ScrollView>
    </KeyboardAvoid>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { backgroundColor: colors.background },
  content: { padding: spacing.xl, gap: spacing.l },
  text: { fontSize: 16, color: colors.text, lineHeight: 22 },
  group: { gap: spacing.xs },
  name: { fontSize: 16, fontWeight: '600', color: colors.text },
  muted: { color: colors.muted },
}));
