import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps, ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { createStyles, spacing, useColors } from '../../../ui/theme';

/** A whole screen that says one thing, with what can be done about it. */
export function ListMessage({
  icon,
  title,
  text,
  children,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  title: string;
  text?: string;
  children?: ReactNode;
}) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Ionicons name={icon} size={56} color={colors.primary} style={styles.icon} />
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {text && <Text style={styles.text}>{text}</Text>}
      <View style={styles.actions}>{children}</View>
    </ScrollView>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.m, maxWidth: 480, width: '100%', alignSelf: 'center' },
  icon: { textAlign: 'center' },
  title: { fontSize: 24, lineHeight: 31, fontWeight: '700', textAlign: 'center', color: colors.text },
  text: { fontSize: 16, lineHeight: 23, textAlign: 'center', color: colors.muted },
  actions: { gap: spacing.s, marginTop: spacing.l },
}));
