import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';
import { useI18n } from '../../../i18n';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { GOAL_ICONS, iconOf } from '../icons';

/** Tells goals apart at a glance. The name says the same, so screen readers skip it. */
export function GoalIcon({ goal, large }: { goal: { name: string; icon?: string }; large?: boolean }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View
      style={[styles.tile, large && styles.large]}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      <Ionicons name={iconOf(goal)} size={large ? 36 : 20} color={large ? colors.primaryText : colors.primary} />
    </View>
  );
}

export function IconChoice({ value, onChange }: { value: string; onChange: (icon: string) => void }) {
  const { t } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={styles.choice} accessibilityRole="radiogroup" accessibilityLabel={t('savings.icon')}>
      {GOAL_ICONS.map((icon, index) => {
        const selected = icon === value;
        return (
          <Pressable
            key={icon}
            style={[styles.option, selected && styles.selected]}
            accessibilityRole="radio"
            aria-checked={selected}
            accessibilityLabel={t('savings.iconNumber', { number: index + 1 })}
            onPress={() => onChange(icon)}
          >
            <Ionicons name={icon} size={22} color={selected ? colors.primaryText : colors.text} />
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  tile: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  large: { width: 80, height: 80, borderRadius: 40, backgroundColor: colors.primary },
  choice: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s, marginTop: spacing.s },
  option: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  selected: { backgroundColor: colors.primary, borderColor: colors.primary },
}));
