import { useState } from 'react';
import { Text, View } from 'react-native';
import { useI18n } from '../../i18n';
import { Button } from '../../ui/components';
import { useLayout } from '../../ui/layout';
import { MessageHost } from '../../ui/messages';
import { createStyles, spacing } from '../../ui/theme';
import { canSendFeedback } from '../feedback';
import { FeedbackSheet } from './FeedbackSheet';

/** Takes the place of the whole app after an error while rendering, so it cannot rely on the session or navigation. */
export function CrashScreen({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const { t } = useI18n();
  const styles = useStyles();
  const { column } = useLayout();
  const [telling, setTelling] = useState(false);
  return (
    <View style={[styles.screen, column]}>
      <View style={styles.content}>
        <Text style={styles.title} accessibilityRole="header">
          {t('crash.title')}
        </Text>
        <Text style={styles.text}>{t('crash.text')}</Text>
        <Button title={t('crash.retry')} onPress={onRetry} />
        {canSendFeedback() && <Button title={t('crash.tell')} variant="secondary" onPress={() => setTelling(true)} />}
      </View>
      {telling && <FeedbackSheet crash={error} onClose={() => setTelling(false)} />}
      <MessageHost />
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, justifyContent: 'center', backgroundColor: colors.background },
  content: { padding: spacing.xl, gap: spacing.l },
  title: { fontSize: 24, fontWeight: '700', color: colors.text },
  text: { fontSize: 16, lineHeight: 22, color: colors.muted },
}));
