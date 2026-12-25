import { Linking, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import policy from '../../../PRIVACY.md';
import { useI18n } from '../../i18n';
import { parseMarkdown, partWithTitle, type Span } from '../../lib/markdown';
import { createStyles, spacing } from '../../ui/theme';

const blocks = parseMarkdown(policy);

/** PRIVACY.md in the language of the app. Can be read before signing in. */
export function PrivacyScreen() {
  const { t } = useI18n();
  const styles = useStyles();
  const insets = useSafeAreaInsets();

  const content = (spans: Span[]) =>
    spans.map(({ text, bold, url }, index) =>
      url ? (
        <Text key={index} accessibilityRole="link" style={styles.link} onPress={() => void Linking.openURL(url)}>
          {text}
        </Text>
      ) : (
        <Text key={index} style={bold && styles.bold}>
          {text}
        </Text>
      ),
    );

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: spacing.xl + insets.bottom }]}
    >
      {partWithTitle(blocks, t('privacy.title')).map(({ type, spans }, index) => {
        if (type === 'heading') {
          return (
            <Text key={index} accessibilityRole="header" style={styles.heading}>
              {content(spans)}
            </Text>
          );
        }
        if (type === 'item') {
          return (
            <View key={index} style={styles.item}>
              <Text style={styles.text}>•</Text>
              <Text style={[styles.text, styles.itemText]}>{content(spans)}</Text>
            </View>
          );
        }
        return (
          <Text key={index} style={styles.text}>
            {content(spans)}
          </Text>
        );
      })}
    </ScrollView>
  );
}

const useStyles = createStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.l, gap: spacing.m },
  heading: { fontSize: 20, fontWeight: '700', color: colors.text, marginTop: spacing.m },
  text: { fontSize: 16, lineHeight: 24, color: colors.text },
  item: { flexDirection: 'row', gap: spacing.s },
  itemText: { flex: 1 },
  bold: { fontWeight: '600' },
  link: { color: colors.primary, textDecorationLine: 'underline' },
}));
