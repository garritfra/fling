import { statusCodes } from '@react-native-google-signin/google-signin';
import { useState } from 'react';
import { Alert, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useI18n } from '../../i18n';
import { Button, Centered } from '../../ui/components';
import { createStyles } from '../../ui/theme';
import { signInWithGoogle } from '../auth';

export function SignInScreen() {
  const { t } = useI18n();
  const styles = useStyles();
  const [busy, setBusy] = useState(false);

  async function signIn() {
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code !== statusCodes.IN_PROGRESS) {
        Alert.alert(t('signIn.failed'), error instanceof Error ? error.message : String(error));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <Centered>
        <Text style={styles.title}>Fling</Text>
        <Text style={styles.subtitle}>{t('signIn.subtitle')}</Text>
        <Button title={t('signIn.google')} loading={busy} onPress={signIn} style={styles.button} />
      </Centered>
    </SafeAreaView>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  title: { fontSize: 40, fontWeight: '800', color: colors.primary },
  subtitle: { fontSize: 16, color: colors.muted },
  button: { alignSelf: 'stretch' },
}));
