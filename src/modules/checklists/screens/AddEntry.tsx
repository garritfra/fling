import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useToday } from '../../../core/useToday';
import { useI18n } from '../../../i18n';
import { relativeDay } from '../../../lib/days';
import { Input, type InputRef } from '../../../ui/components';
import { SheetFrame } from '../../../ui/sheets';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import { entryText } from '../entries';
import { DuePage } from './DuePage';

/** Android only opens the keyboard once the sheet is gone. */
const FOCUS_DELAY_MS = 100;

/**
 * The input for new entries. Keeps the text to itself, so that typing does not render the whole list. The due date only
 * appears once there is something to add, so that lists without due dates are not bothered with it.
 */
export function AddEntry({ onAdd }: { onAdd: (text: string, dueOn?: string) => void }) {
  const { t, language } = useI18n();
  const colors = useColors();
  const styles = useStyles();
  const today = useToday();
  const input = useRef<InputRef>(null);
  const [text, setText] = useState('');
  const [dueOn, setDueOn] = useState<string>();
  const [choosing, setChoosing] = useState(false);
  const [chosen, setChosen] = useState(0);
  const [dueWidth, setDueWidth] = useState(0);
  const withDue = !!text || !!dueOn;
  const day = dueOn && relativeDay(dueOn, today, language);

  // Back to the input, to go on typing or add the entry with Enter. The closing sheet would take the focus away again.
  useEffect(() => {
    if (chosen === 0) return;
    const timer = setTimeout(() => input.current?.focus(), FOCUS_DELAY_MS);
    return () => clearTimeout(timer);
  }, [chosen]);

  return (
    <View>
      <Input
        ref={input}
        style={[styles.input, withDue && { paddingRight: dueWidth }]}
        value={text}
        onChangeText={setText}
        placeholder={t('lists.addEntry')}
        returnKeyType="done"
        submitBehavior="submit"
        onSubmitEditing={() => {
          const entry = entryText(text);
          if (!entry) return;
          onAdd(entry, dueOn);
          setText('');
          setDueOn(undefined);
        }}
      />
      {withDue && (
        <Pressable
          style={({ pressed }) => [styles.due, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={day ? t('due.change', { day }) : t('due.add')}
          onLayout={({ nativeEvent }) => setDueWidth(nativeEvent.layout.width)}
          onPress={() => setChoosing(true)}
        >
          {day && <Text style={styles.day}>{day}</Text>}
          <Ionicons name={day ? 'calendar' : 'calendar-outline'} size={22} color={colors.primary} />
        </Pressable>
      )}
      {choosing && (
        <SheetFrame onClose={() => setChoosing(false)}>
          <DuePage
            value={dueOn}
            onChange={(value) => {
              setDueOn(value);
              setChoosing(false);
              setChosen((count) => count + 1);
            }}
            onClose={() => setChoosing(false)}
          />
        </SheetFrame>
      )}
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  input: { fontSize: 17 },
  due: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    minWidth: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.m,
  },
  day: { fontSize: 15, fontWeight: '600', color: colors.primary },
  pressed: { opacity: 0.6 },
}));
