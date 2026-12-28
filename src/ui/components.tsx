import Ionicons from '@expo/vector-icons/Ionicons';
import {
  Children,
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ComponentRef,
  type ReactNode,
  type Ref,
} from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useI18n } from '../i18n';
import { createStyles, spacing, useColors } from './theme';

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
}) {
  const colors = useColors();
  const styles = useStyles();
  const primary = variant === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        primary ? styles.buttonPrimary : styles.buttonSecondary,
        (pressed || disabled) && { opacity: 0.6 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={primary ? colors.primaryText : colors.primary} />
      ) : (
        <Text
          style={[
            styles.buttonText,
            { color: primary ? colors.primaryText : variant === 'danger' ? colors.danger : colors.primary },
          ]}
        >
          {title}
        </Text>
      )}
    </Pressable>
  );
}

/** The field behind `Input`, e.g. to focus it. */
export type InputRef = ComponentRef<typeof TextInput>;

export function Input(props: TextInputProps & { ref?: Ref<InputRef> }) {
  const colors = useColors();
  const styles = useStyles();
  return <TextInput placeholderTextColor={colors.muted} {...props} {...webSubmit(props)} style={[styles.input, props.style]} />;
}

/**
 * react-native-web only knows `blurOnSubmit`, the predecessor of `submitBehavior`. Without this, the field would lose
 * focus after each entry. In a multiline field it only submits (instead of adding a line) if it may also lose focus.
 */
function webSubmit({ submitBehavior, multiline = false }: TextInputProps) {
  return Platform.OS === 'web' && submitBehavior === 'submit' ? { blurOnSubmit: multiline } : undefined;
}

/**
 * Text field for a stored value that is changed without a save button (e.g. a name).
 *
 * The text is committed when the field loses focus, but also when the keyboard closes or the field
 * disappears. Both happen without the field losing focus: users who close the keyboard after typing
 * or tap "Done" or "Back" right away would otherwise have changed nothing.
 *
 * `onCommit` receives the trimmed text. If it returns `false` (not readable), the field shows the
 * stored value again. Empty text is only committed with `allowEmpty`.
 */
export function CommitInput({
  value,
  onCommit,
  allowEmpty = false,
  ...props
}: Omit<TextInputProps, 'value' | 'onChangeText' | 'onEndEditing' | 'onBlur'> & {
  value: string;
  onCommit: (text: string) => boolean | void;
  allowEmpty?: boolean;
  ref?: Ref<InputRef>;
}) {
  const [text, setText] = useState(value);
  // If the stored value changes (also from another device), the field shows it.
  const [shown, setShown] = useState(value);
  if (value !== shown) {
    setShown(value);
    setText(value);
  }

  const latest = useRef({ text, value, onCommit, allowEmpty });
  /** Last committed text. It is not committed again until the stored value catches up. */
  const committed = useRef<string | null>(null);
  useEffect(() => {
    if (latest.current.value !== value) committed.current = null;
    latest.current = { text, value, onCommit, allowEmpty };
  });

  /** Returns `false` if the text cannot be committed. */
  const commit = useCallback((): boolean => {
    const current = latest.current;
    const trimmed = current.text.trim();
    if (trimmed === current.value || trimmed === committed.current) return true;
    if (!trimmed && !current.allowEmpty) return false;
    if (current.onCommit(trimmed) === false) {
      // Hiding the keyboard and leaving the field both commit. A rejected text must not ask twice.
      latest.current = { ...current, text: current.value };
      return false;
    }
    committed.current = trimmed;
    return true;
  }, []);

  const commitOrReset = useCallback(() => {
    if (!commit()) setText(latest.current.value);
  }, [commit]);

  useEffect(() => {
    const subscription = Keyboard.addListener('keyboardDidHide', commitOrReset);
    return () => {
      subscription.remove();
      commit();
    };
  }, [commit, commitOrReset]);

  // react-native-web has no `onEndEditing`. Committing twice does no harm.
  return <Input {...props} value={text} onChangeText={setText} onEndEditing={commitOrReset} onBlur={commitOrReset} />;
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

/** Groups rows (`Row`) on one surface, with a line between them. */
export function Card({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.card}>
      {Children.toArray(children).map((row, index) => (
        <Fragment key={index}>
          {index > 0 && <View style={styles.cardLine} />}
          {row}
        </Fragment>
      ))}
    </View>
  );
}

/**
 * One line in a `Card` or a sheet: what it is on the left, its state or where it leads on the right.
 * Without `onPress` it only shows something.
 */
export function Row({
  title,
  detail,
  value,
  icon,
  leading,
  trailing,
  chevron,
  tone,
  disabled,
  loading,
  accessibilityRole = 'button',
  checked,
  onPress,
}: {
  title: string;
  /** Second line: what the row is or does, if the title does not say it. */
  detail?: string;
  /** Current setting, shown on the right. */
  value?: string;
  icon?: ComponentProps<typeof Ionicons>['name'];
  /** Instead of `icon`, e.g. an avatar. */
  leading?: ReactNode;
  /** Instead of the chevron, e.g. a switch or a check mark. */
  trailing?: ReactNode;
  /** The row leads to another screen or sheet. */
  chevron?: boolean;
  /** `accent` for adding something, `danger` for what cannot be undone. */
  tone?: 'accent' | 'danger';
  disabled?: boolean;
  loading?: boolean;
  accessibilityRole?: 'button' | 'radio' | 'switch' | 'checkbox';
  /** For `radio`, `switch` and `checkbox`. */
  checked?: boolean;
  onPress?: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const color = tone === 'danger' ? colors.danger : tone === 'accent' ? colors.primary : colors.text;
  const content = (
    <>
      {leading ?? (icon && <Ionicons name={icon} size={22} color={tone ? color : colors.muted} />)}
      <View style={styles.rowText}>
        <Text style={[styles.rowTitle, { color }]}>{title}</Text>
        {detail && <Text style={styles.rowDetail}>{detail}</Text>}
      </View>
      {value && <Text style={styles.rowValue}>{value}</Text>}
      {loading ? (
        <ActivityIndicator color={colors.primary} />
      ) : (
        (trailing ?? (chevron && <Ionicons name="chevron-forward" size={18} color={colors.muted} />))
      )}
    </>
  );
  if (!onPress) return <View style={styles.row}>{content}</View>;
  return (
    <Pressable
      accessibilityRole={accessibilityRole}
      accessibilityState={{ disabled: disabled || loading, checked }}
      // Browsers do not get `accessibilityState`.
      aria-checked={checked}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [styles.row, (pressed || disabled) && styles.rowFaded]}
    >
      {content}
    </Pressable>
  );
}

/** A `Row` that is a switch as a whole. The control on the right only shows its state. */
export function SwitchRow({ value, onChange, ...row }: Pick<ComponentProps<typeof Row>, 'title' | 'detail' | 'icon'> & {
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  const colors = useColors();
  return (
    <Row
      {...row}
      accessibilityRole="switch"
      checked={value}
      trailing={
        <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants">
          <Switch
            value={value}
            trackColor={{ true: colors.primary, false: colors.muted }}
            thumbColor="#FFFFFF"
            // react-native-web has its own color for the thumb of a switch that is on.
            {...(Platform.OS === 'web' && { activeThumbColor: '#FFFFFF' })}
          />
        </View>
      }
      onPress={() => onChange(!value)}
    />
  );
}

export function Chip({
  label,
  selected,
  checked = selected,
  radio = false,
  accessibilityLabel,
  onPress,
  onLongPress,
}: {
  label: string;
  selected?: boolean;
  /** For screen readers, if the chip can also be half selected. */
  checked?: boolean | 'mixed';
  /** Only one of the chips can be selected. They belong in a `radiogroup`. */
  radio?: boolean;
  accessibilityLabel?: string;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole={checked === undefined ? 'button' : radio ? 'radio' : 'checkbox'}
      // Browsers do not get `accessibilityState`.
      aria-checked={checked}
      accessibilityLabel={accessibilityLabel}
      hitSlop={{ top: 6, bottom: 6 }}
      onPress={onPress}
      onLongPress={onLongPress}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

/** Integer with minus/plus, e.g. servings. */
export function Stepper({ value, onChange, min = 1 }: { value: number; onChange: (value: number) => void; min?: number }) {
  const { t } = useI18n();
  const styles = useStyles();
  const step = (delta: number) => onChange(Math.max(min, Math.round(value) + delta));
  return (
    <View style={styles.stepper}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('stepper.less')}
        hitSlop={8}
        disabled={value <= min}
        onPress={() => step(-1)}
        style={[styles.stepperButton, value <= min && { opacity: 0.4 }]}
      >
        <Text style={styles.stepperSign}>−</Text>
      </Pressable>
      <Text style={styles.stepperValue}>{value}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('stepper.more')}
        hitSlop={8}
        onPress={() => step(1)}
        style={styles.stepperButton}
      >
        <Text style={styles.stepperSign}>+</Text>
      </Pressable>
    </View>
  );
}

/**
 * Keeps the content above the keyboard. The app draws below the system bars (edge-to-edge), so
 * Android does not shrink the window on its own when the keyboard opens.
 */
export function KeyboardAvoid({
  children,
  style,
  offset = 0,
}: {
  children: ReactNode;
  style?: ViewStyle;
  /** Height of whatever is above this area. On screens with a stack header, its height (`useHeaderHeight`). */
  offset?: number;
}) {
  const styles = useStyles();
  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={offset} style={[styles.keyboardAvoid, style]}>
      {children}
    </KeyboardAvoidingView>
  );
}

export function Centered({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <View style={styles.centered}>{children}</View>;
}

const useStyles = createStyles((colors) => ({
  button: {
    paddingVertical: spacing.m,
    paddingHorizontal: spacing.l,
    borderRadius: 10,
    alignItems: 'center',
  },
  buttonPrimary: { backgroundColor: colors.primary },
  buttonSecondary: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  buttonText: { fontSize: 16, fontWeight: '600' },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: spacing.m,
    paddingVertical: spacing.m,
    fontSize: 16,
    color: colors.text,
  },
  section: { marginBottom: spacing.xl, gap: spacing.s },
  sectionTitle: { fontSize: 13, fontWeight: '600', color: colors.muted, textTransform: 'uppercase' },
  card: { backgroundColor: colors.surface, borderRadius: 12, overflow: 'hidden' },
  cardLine: { height: StyleSheet.hairlineWidth, marginLeft: spacing.l, backgroundColor: colors.border },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.m,
    minHeight: 56,
    paddingHorizontal: spacing.l,
    paddingVertical: spacing.m,
  },
  rowFaded: { opacity: 0.5 },
  rowText: { flex: 1 },
  rowTitle: { fontSize: 17 },
  rowDetail: { fontSize: 13, color: colors.muted, marginTop: 2 },
  rowValue: { fontSize: 15, color: colors.muted },
  chip: {
    paddingVertical: spacing.s,
    paddingHorizontal: spacing.m,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.text },
  chipTextSelected: { color: colors.primaryText, fontWeight: '600' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.m },
  stepperButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  stepperSign: { fontSize: 22, color: colors.primary, lineHeight: 26 },
  stepperValue: { fontSize: 20, fontWeight: '600', color: colors.text, minWidth: 32, textAlign: 'center' },
  keyboardAvoid: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.l },
}));
