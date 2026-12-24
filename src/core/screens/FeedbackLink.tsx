import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { useI18n } from '../../i18n';
import { createStyles, spacing, useColors } from '../../ui/theme';
import { FeedbackSheet } from './FeedbackSheet';

/** A quiet line at the end of each tab, below everything else, so that feedback is easy to find but never in the way. */
export function FeedbackLink() {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        style={({ pressed }) => [styles.link, pressed && styles.pressed]}
        onPress={() => setOpen(true)}
      >
        <Ionicons name="chatbubble-ellipses-outline" size={16} color={colors.muted} />
        <Text style={styles.text}>
          {t('feedback.question')} <Text style={styles.action}>{t('feedback.tell')}</Text>
        </Text>
      </Pressable>
      {open && <FeedbackSheet onClose={() => setOpen(false)} />}
    </>
  );
}

const useStyles = createStyles((colors) => ({
  // Only as wide as its text, so that a tap next to it does nothing.
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: spacing.s,
    minHeight: 48,
    marginTop: spacing.l,
    paddingHorizontal: spacing.m,
  },
  pressed: { opacity: 0.6 },
  text: { flexShrink: 1, fontSize: 14, color: colors.muted },
  action: { fontWeight: '600', textDecorationLine: 'underline' },
}));
