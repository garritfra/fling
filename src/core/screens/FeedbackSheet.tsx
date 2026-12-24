import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useI18n } from '../../i18n';
import { MAX_FEEDBACK_LENGTH } from '../../lib/feedback';
import { Button, Card, Input, Row, Toggle } from '../../ui/components';
import { Alert, showToast } from '../../ui/messages';
import { afterClosing, Sheet } from '../../ui/sheets';
import { createStyles, spacing } from '../../ui/theme';
import { openGitHubIssue, replyAddress, sendFeedback } from '../feedback';

/** Offline, there is no answer to wait for. */
const ANSWER_TIMEOUT_MS = 1_000;

/** What was typed but not sent, until the app closes. A tap outside closes the sheet and must not cost the text. */
let draft = '';

/** Feedback to the developers. After a crash, it asks for what led to it and includes the error. */
export function FeedbackSheet({ crash, onClose }: { crash?: Error; onClose: () => void }) {
  const { t } = useI18n();
  const styles = useStyles();
  const [text, setText] = useState(draft);
  const [mayReply, setMayReply] = useState(false);
  const email = replyAddress();
  const placeholder = t(crash ? 'crash.placeholder' : 'feedback.placeholder');

  function change(value: string) {
    draft = value;
    setText(value);
  }

  function send() {
    draft = '';
    onClose();
    const sending = sendFeedback(crash ? { type: 'crash', text, error: crash.message } : { type: 'message', text }, mayReply);
    sending.catch((error) => {
      console.warn('Feedback was not sent', error);
      draft ||= text;
      afterClosing(() => Alert.alert(t('feedback.notSent'), t('feedback.notSentText')));
    });
    Promise.race([sending, new Promise((resolve) => setTimeout(resolve, ANSWER_TIMEOUT_MS))]).then(
      () => showToast(t('feedback.thanks')),
      // Reported above.
      () => undefined,
    );
  }

  return (
    <Sheet
      title={t(crash ? 'crash.tell' : 'feedback.give')}
      onClose={onClose}
      footer={<Button title={t('feedback.send')} disabled={!text.trim()} onPress={send} />}
    >
      <View style={styles.content}>
        <Input
          value={text}
          onChangeText={change}
          placeholder={placeholder}
          accessibilityLabel={placeholder}
          maxLength={MAX_FEEDBACK_LENGTH}
          multiline
          autoFocus
          style={styles.input}
        />
        {email && (
          <Card>
            <Row
              title={t('feedback.mayReply')}
              detail={email}
              accessibilityRole="switch"
              checked={mayReply}
              trailing={<Toggle value={mayReply} />}
              onPress={() => setMayReply(!mayReply)}
            />
          </Card>
        )}
        <Text style={styles.muted}>{t(crash ? 'crash.included' : 'feedback.included')}</Text>
        <Pressable
          accessibilityRole="link"
          style={styles.link}
          onPress={() => openGitHubIssue().catch(() => Alert.alert(t('feedback.title'), t('feedback.failed')))}
        >
          <Text style={styles.linkText}>{t('feedback.github')}</Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

const useStyles = createStyles((colors) => ({
  content: { gap: spacing.m },
  input: { minHeight: 120, maxHeight: 240, textAlignVertical: 'top' },
  muted: { fontSize: 13, color: colors.muted },
  link: { minHeight: 48, justifyContent: 'center' },
  linkText: { fontSize: 15, color: colors.primary },
}));
