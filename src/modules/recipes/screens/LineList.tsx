import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, useCallback, type ReactNode, type RefObject } from 'react';
import { Pressable, Text, View } from 'react-native';
import type Animated from 'react-native-reanimated';
import type { AnimatedRef } from 'react-native-reanimated';
import Sortable, { type SortableGridRenderItem } from 'react-native-sortables';
import type { InputRef } from '../../../ui/components';
import { createStyles, spacing, useColors } from '../../../ui/theme';
import type { Line, LineType, Lines } from '../useLines';
import { PlainInput } from './PlainInput';

/** Number of a step, including its margins. */
const NUMBER_WIDTH = 40;

/** What a list of ingredients and a list of steps do differently. Everything in it must stay stable between renders. */
interface LineLook<T> {
  type: LineType<T>;
  /** Steps have a number, ingredients do not. */
  numbered?: boolean;
  /** For screen readers. */
  label: (index: number) => string;
  removeLabel: (text: string) => string;
  /** What was understood of a line. `active`: the line is being edited, so it may say more. */
  renderInfo?: (line: { key: string; value: T }, active: boolean) => ReactNode;
}

/**
 * Lines on one surface: plain text that is changed directly and a handle for the order. The line being edited also
 * shows what else can be done with it.
 */
export function LineList<T>({
  state,
  addInput,
  scrollRef,
  placeholder,
  ...look
}: LineLook<T> & {
  state: Lines<T>;
  addInput: RefObject<InputRef | null>;
  scrollRef: AnimatedRef<Animated.ScrollView>;
  /** For the field below the lines. */
  placeholder: string;
}) {
  const styles = useStyles();
  const { type, numbered, label, removeLabel, renderInfo } = look;
  const { lines, draft, active, register, change, commit, remove, submit, setActive, reorder } = state;

  const renderItem = useCallback<SortableGridRenderItem<Line<T>>>(
    ({ item, index }) => (
      <LineRow
        line={item}
        index={index}
        active={active === item.key}
        type={type}
        numbered={numbered}
        label={label}
        removeLabel={removeLabel}
        renderInfo={renderInfo}
        register={register}
        onChange={change}
        onFocus={setActive}
        onBlur={commit}
        onSubmit={submit}
        onRemove={remove}
      />
    ),
    [active, type, numbered, label, removeLabel, renderInfo, register, change, setActive, commit, submit, remove],
  );

  return (
    <View style={styles.card}>
      {lines.length > 0 && (
        <Sortable.Grid
          columns={1}
          data={lines}
          keyExtractor={lineKey}
          renderItem={renderItem}
          customHandle
          dragActivationDelay={0}
          activeItemScale={1}
          overDrag="none"
          scrollableRef={scrollRef}
          onDragEnd={({ fromIndex, toIndex, data }) => fromIndex !== toIndex && reorder(data)}
        />
      )}
      <View style={[styles.line, lines.length > 0 && styles.divider]}>
        {numbered && <StepNumber number={lines.length + 1} next={!draft.trim()} />}
        <View style={styles.body}>
          <PlainInput
            ref={addInput}
            value={draft}
            multiline
            inset={numbered ? NUMBER_WIDTH : 0}
            placeholder={placeholder}
            accessibilityLabel={label(lines.length)}
            returnKeyType="next"
            submitBehavior="submit"
            onChangeText={state.changeDraft}
            onFocus={() => setActive(null)}
            onSubmitEditing={state.submitDraft}
          />
        </View>
      </View>
    </View>
  );
}

function lineKey(line: { key: string }): string {
  return line.key;
}

interface LineRowProps<T> extends LineLook<T> {
  line: Line<T>;
  index: number;
  active: boolean;
  register: (key: string, input: InputRef | null) => void;
  onChange: (key: string, text: string) => void;
  onFocus: (key: string) => void;
  onBlur: (key: string) => void;
  onSubmit: (key: string, empty: boolean) => void;
  onRemove: (key: string) => void;
}

const LineRow = memo(function LineRow<T>({
  line: { key, text, value },
  index,
  active,
  type,
  numbered,
  label,
  removeLabel,
  renderInfo,
  register,
  onChange,
  onFocus,
  onBlur,
  onSubmit,
  onRemove,
}: LineRowProps<T>) {
  const colors = useColors();
  const styles = useStyles();
  const ref = useCallback((input: InputRef | null) => register(key, input), [register, key]);
  const empty = !text.trim();
  return (
    <View style={[styles.line, index > 0 && styles.divider]}>
      {numbered && <StepNumber number={index + 1} />}
      <View style={styles.body}>
        <PlainInput
          ref={ref}
          value={text}
          multiline
          inset={numbered ? NUMBER_WIDTH : 0}
          accessibilityLabel={label(index)}
          returnKeyType="next"
          submitBehavior="submit"
          onChangeText={(changed) => onChange(key, changed)}
          onFocus={() => onFocus(key)}
          onBlur={() => onBlur(key)}
          onSubmitEditing={() => onSubmit(key, empty)}
        />
        {!empty && (
          <View style={[styles.info, numbered && styles.infoNumbered]}>
            <View style={styles.infoText}>{renderInfo?.({ key, value: type.read(text, value) }, active)}</View>
            {active && (
              <Pressable
                style={styles.remove}
                accessibilityRole="button"
                accessibilityLabel={removeLabel(text)}
                onPress={() => onRemove(key)}
              >
                <Ionicons name="trash-outline" size={20} color={colors.muted} />
              </Pressable>
            )}
          </View>
        )}
      </View>
      {/* Dragging only works on the handle, the text field stays free for typing. */}
      <Sortable.Handle style={styles.handle}>
        <Ionicons name="reorder-two" size={22} color={colors.muted} />
      </Sortable.Handle>
    </View>
  );
  // `memo` loses the type parameter.
}) as <T>(props: LineRowProps<T>) => ReactNode;

function StepNumber({ number, next }: { number: number; next?: boolean }) {
  const styles = useStyles();
  return (
    <View style={[styles.number, next && styles.numberNext]}>
      <Text style={[styles.numberText, next && styles.numberNextText]}>{number}</Text>
    </View>
  );
}

const useStyles = createStyles((colors) => ({
  card: { backgroundColor: colors.surface, borderRadius: 12, overflow: 'hidden' },
  line: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: colors.surface },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  body: { flex: 1 },
  handle: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  info: { flexDirection: 'row', alignItems: 'center', paddingLeft: spacing.l },
  infoNumbered: { paddingLeft: spacing.m },
  infoText: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.l },
  // Below the handle, so that nothing else in the line moves when it appears.
  remove: { width: 48, height: 40, marginTop: -spacing.s, marginRight: -48, alignItems: 'center', justifyContent: 'center' },
  number: {
    width: 28,
    height: 28,
    borderRadius: 14,
    marginTop: 10,
    marginLeft: spacing.l,
    marginRight: -spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  numberNext: { backgroundColor: colors.background },
  numberText: { fontSize: 15, fontWeight: '700', color: colors.primaryText },
  numberNextText: { color: colors.muted },
}));
