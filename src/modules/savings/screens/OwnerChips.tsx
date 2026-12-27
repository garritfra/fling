import { View } from 'react-native';
import { useI18n } from '../../../i18n';
import { Chip } from '../../../ui/components';
import { createStyles, spacing } from '../../../ui/theme';
import type { SavingsView } from '../useSavings';
import { FieldLabel } from './parts';

/** Who an account or goal belongs to. Not shown to someone who is alone in the household. */
export function OwnerChips({
  label,
  view,
  value,
  onChange,
}: {
  label: string;
  view: SavingsView;
  value: string | undefined;
  onChange: (personId: string | undefined) => void;
}) {
  const { t } = useI18n();
  const styles = useStyles();
  if (view.owners.length < 2 && value === undefined) return null;
  const known = value === undefined || view.owners.some((person) => person.id === value);
  const ids = [undefined, ...view.owners.map((person) => person.id), ...(known ? [] : [value])];
  return (
    <>
      <FieldLabel>{label}</FieldLabel>
      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {ids.map((id) => (
          <Chip
            key={id ?? ''}
            radio
            label={id ? view.nameOf(id) : t('savings.together')}
            selected={value === id}
            onPress={() => onChange(id)}
          />
        ))}
      </View>
    </>
  );
}

const useStyles = createStyles(() => ({ chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s } }));
