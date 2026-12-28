import { useCallback, useRef, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { useI18n } from '../../../i18n';
import { Input, type InputRef } from '../../../ui/components';
import { useLayout } from '../../../ui/layout';
import { createStyles, spacing } from '../../../ui/theme';

/**
 * Amounts that are edited like cells of a spreadsheet: all of them are fields right away, a tap selects what is in one,
 * and they can calculate ("5200+350").
 */
export function useCells(initial: Record<string, string>) {
  const [start] = useState(initial);
  const [texts, setTexts] = useState(initial);
  const [focused, setFocused] = useState<string>();
  /** Puts the cursor behind a sign that was just inserted. Otherwise, the next digit could replace everything. */
  const [cursor, setCursor] = useState<number>();
  const fields = useRef(new Map<string, InputRef>());

  const set = useCallback((id: string, text: string) => {
    setCursor(undefined);
    setTexts((current) => ({ ...current, [id]: text }));
  }, []);
  const register = useCallback((id: string, field: InputRef | null) => {
    if (field) fields.current.set(id, field);
    else fields.current.delete(id);
  }, []);
  const focus = useCallback((id: string) => fields.current.get(id)?.focus(), []);
  const insert = useCallback(
    (sign: string) => {
      if (!focused) return;
      const text = `${(texts[focused] ?? '').replace(/[+−-]\s*$/, '')}${sign}`;
      setTexts({ ...texts, [focused]: text });
      setCursor(text.length);
      // In the browser, the button has taken the focus.
      setTimeout(() => focus(focused));
    },
    [focused, texts, focus],
  );

  const isChanged = (id: string) => (texts[id] ?? '') !== (start[id] ?? '');
  const changed = Object.keys(texts).some(isChanged);
  return { texts, set, focused, setFocused, cursor, register, focus, insert, isChanged, changed };
}

export type Cells = ReturnType<typeof useCells>;

export function CellRow({
  cells,
  id,
  title,
  detail,
  bad,
  sign,
  label = title,
  autoFocus,
}: {
  cells: Cells;
  id: string;
  title: string;
  detail?: string;
  /** Something is wrong with the amount, `detail` says what. */
  bad?: boolean;
  /** In front of the field, if the amount can only go in one direction. */
  sign?: string;
  /** For screen readers, if the title alone is not clear. */
  label?: string;
  autoFocus?: boolean;
}) {
  const styles = useStyles();
  const text = cells.texts[id] ?? '';
  const calculating = /[+−-]\s*$/.test(text);
  const cursor = cells.focused === id ? cells.cursor : undefined;
  return (
    <View style={styles.row}>
      <Pressable style={styles.text} accessible={false} focusable={false} onPress={() => cells.focus(id)}>
        <Text style={styles.title}>{title}</Text>
        {detail ? <Text style={[styles.detail, bad && styles.bad]}>{detail}</Text> : null}
      </Pressable>
      {sign && <Text style={styles.sign}>{sign}</Text>}
      <Input
        ref={(field) => cells.register(id, field)}
        style={[styles.cell, bad && styles.cellBad]}
        value={text}
        onChangeText={(value) => cells.set(id, value)}
        onFocus={() => cells.setFocused(id)}
        selectTextOnFocus={!calculating}
        selection={cursor === undefined ? undefined : { start: cursor, end: cursor }}
        keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'numeric'}
        inputMode={Platform.OS === 'web' ? 'decimal' : undefined}
        placeholder="0"
        accessibilityLabel={label}
        autoFocus={autoFocus}
        autoCorrect={false}
      />
    </View>
  );
}

/** Number pads have no plus. Shows up with the first field that is tapped, and is not needed with a real keyboard. */
export function CalculatorKeys({ cells }: { cells: Cells }) {
  const { t } = useI18n();
  const styles = useStyles();
  const { wide } = useLayout();
  if (wide || !cells.focused) return null;
  return (
    <View style={styles.keys}>
      <Text style={styles.detail}>{t('savings.calculate')}</Text>
      {[
        ['+', t('savings.plus')],
        ['−', t('savings.minus')],
      ].map(([sign, label]) => (
        <Pressable
          key={sign}
          style={({ pressed }) => [styles.key, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={label}
          onPress={() => cells.insert(sign)}
        >
          <Text style={styles.keyText}>{sign}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.s,
    minHeight: 60,
    paddingLeft: spacing.l,
    paddingRight: spacing.s,
    paddingVertical: spacing.s,
  },
  text: { flex: 1 },
  title: { fontSize: 17, color: colors.text },
  detail: { fontSize: 13, color: colors.muted, marginTop: 2 },
  bad: { color: colors.danger },
  sign: { fontSize: 17, color: colors.muted },
  cell: {
    width: 116,
    paddingVertical: spacing.s,
    textAlign: 'right',
    backgroundColor: colors.background,
    fontVariant: ['tabular-nums'],
  },
  cellBad: { borderColor: colors.danger },
  keys: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: spacing.s },
  key: {
    width: 56,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  pressed: { opacity: 0.6 },
  keyText: { fontSize: 20, color: colors.primary, lineHeight: 24 },
}));
