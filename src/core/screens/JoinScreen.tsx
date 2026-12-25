import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { useI18n } from '../../i18n';
import { linkFromUrl, screenPath } from '../../lib/links';
import { Button, Input } from '../../ui/components';
import { createStyles, spacing } from '../../ui/theme';
import { normalizeInviteCode } from '../household';
import { linkHosts } from '../webOrigin';
import { useJoin } from './useJoin';

export function JoinScreen() {
  const { t } = useI18n();
  const styles = useStyles();
  const { join, joining } = useJoin();
  const [code, setCode] = useState('');

  function submit() {
    // Some paste the whole link they received instead of tapping it.
    const link = linkFromUrl(code, linkHosts);
    if (link) router.replace(screenPath(link));
    else void join(normalizeInviteCode(code));
  }

  return (
    <View style={styles.screen}>
      <Text style={styles.text}>{t('join.text')}</Text>
      <Input
        style={styles.code}
        value={code}
        onChangeText={setCode}
        placeholder="ABC123"
        autoCapitalize="characters"
        autoCorrect={false}
        autoFocus
      />
      <Button
        title={t('join.submit')}
        loading={joining}
        disabled={normalizeInviteCode(code).length < 6}
        onPress={submit}
      />
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background, padding: spacing.xl, gap: spacing.l },
  text: { fontSize: 16, color: colors.text },
  code: { fontSize: 28, letterSpacing: 6, textAlign: 'center', fontWeight: '700' },
}));
