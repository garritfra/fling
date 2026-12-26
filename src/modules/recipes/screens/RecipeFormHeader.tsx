import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack } from 'expo-router';
import { useEffect, useMemo, useRef } from 'react';
import { Pressable, Text } from 'react-native';
import { useI18n } from '../../../i18n';
import { useLayout } from '../../../ui/layout';
import { createStyles, spacing, useColors } from '../../../ui/theme';

/**
 * The one action of the form, always visible and without taking space from the keyboard: importing as long as the form
 * is empty, then saving.
 */
export function RecipeFormHeader({ onSave, onImport }: { onSave: () => void; onImport?: () => void }) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const { wide, twoColumns } = useLayout();
  const { paddingHorizontal } = twoColumns;
  // The handlers change with every letter. The header should not.
  const handlers = useRef({ onSave, onImport });
  useEffect(() => {
    handlers.current = { onSave, onImport };
  });
  const importing = onImport !== undefined;

  const options = useMemo(
    () => ({
      headerRight: () =>
        importing ? (
          <Pressable style={styles.button} accessibilityRole="button" onPress={() => handlers.current.onImport?.()}>
            <Ionicons name="download-outline" size={20} color={colors.primary} />
            <Text style={styles.importText}>{t('import.title')}</Text>
          </Pressable>
        ) : (
          <Pressable
            style={({ pressed }) => [styles.button, styles.save, pressed && styles.pressed]}
            accessibilityRole="button"
            onPress={() => handlers.current.onSave()}
          >
            <Text style={styles.saveText}>{t('common.save')}</Text>
          </Pressable>
        ),
      ...(wide && { contentStyle: { backgroundColor: colors.background, paddingHorizontal } }),
    }),
    [importing, wide, paddingHorizontal, t, colors, styles],
  );
  return <Stack.Screen options={options} />;
}

const useStyles = createStyles((colors) => ({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    minHeight: 40,
    paddingHorizontal: spacing.m,
    marginRight: spacing.l,
    borderRadius: 16,
  },
  importText: { fontSize: 16, fontWeight: '600', color: colors.primary },
  save: { paddingHorizontal: spacing.l, backgroundColor: colors.primary },
  saveText: { fontSize: 16, fontWeight: '600', color: colors.primaryText },
  pressed: { opacity: 0.6 },
}));
