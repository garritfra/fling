import { useState, type ReactNode } from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { useI18n } from '../../../i18n';
import { Card } from '../../../ui/components';
import { createStyles, spacing } from '../../../ui/theme';
import { minutesFromText } from '../duration';
import { PlainInput } from './PlainInput';

/** Everything a recipe does not need. */
export interface Details {
  /** As typed, see `minutesFromText`. */
  time: string;
  source: string;
  note: string;
  image?: string;
}

/** The optional fields of the recipe form in one block. */
export function RecipeFormDetails({
  value,
  onChange,
}: {
  value: Details;
  onChange: (change: Partial<Details>) => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  /** The image comes from the source. It cannot be chosen here, but removed. */
  const [originalImage] = useState(value.image);
  const { time, source, note, image } = value;
  return (
    <Card>
      <Detail title={t('form.time')}>
        <PlainInput
          style={styles.input}
          value={time}
          onChangeText={(text) => onChange({ time: text.replace(/[^\d:h ]/gi, '') })}
          // "1:15" becomes 75, so that it is clear how it was understood.
          onBlur={() => onChange({ time: String(minutesFromText(time) ?? '') })}
          placeholder={t('form.timeLabel')}
          accessibilityLabel={t('form.timeLabel')}
          keyboardType="number-pad"
          maxLength={8}
        />
        {time !== '' && <Text style={styles.unit}>min</Text>}
      </Detail>
      <Detail title={t('form.source')}>
        <PlainInput
          style={styles.input}
          value={source}
          onChangeText={(text) => onChange({ source: text })}
          placeholder={t('form.sourcePlaceholder')}
          accessibilityLabel={t('form.source')}
          autoCapitalize="none"
          autoCorrect={false}
        />
      </Detail>
      <Detail title={t('form.note')}>
        <PlainInput
          style={styles.input}
          value={note}
          onChangeText={(text) => onChange({ note: text })}
          placeholder={t('form.notePlaceholder')}
          accessibilityLabel={t('form.note')}
          multiline
        />
      </Detail>
      {originalImage && (
        <Detail title={t('form.image')}>
          <View style={styles.imageRow}>
            {image && <Image source={{ uri: image }} style={styles.image} />}
            <Pressable
              style={styles.imageAction}
              accessibilityRole="button"
              onPress={() => onChange({ image: image ? undefined : originalImage })}
            >
              <Text style={styles.imageActionText}>{image ? t('form.removeImage') : t('form.restoreImage')}</Text>
            </Pressable>
          </View>
        </Detail>
      )}
    </Card>
  );
}

function Detail({ title, children }: { title: string; children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.detail}>
      <Text style={styles.title}>{title}</Text>
      <View style={styles.body}>{children}</View>
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  detail: { flexDirection: 'row' },
  // Lines up with the first line of the field, also when a note is longer.
  title: { width: 88, paddingLeft: spacing.l, paddingTop: spacing.m, fontSize: 17, lineHeight: 24, color: colors.muted },
  body: { flex: 1, justifyContent: 'center' },
  input: { paddingLeft: spacing.m },
  unit: { position: 'absolute', right: spacing.l, fontSize: 15, color: colors.muted },
  imageRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.m, paddingHorizontal: spacing.m },
  image: { width: 56, height: 36, borderRadius: 8, backgroundColor: colors.border },
  imageAction: { minHeight: 48, justifyContent: 'center' },
  imageActionText: { fontSize: 15, fontWeight: '600', color: colors.primary },
}));
