import { useState } from 'react';
import { View } from 'react-native';
import { useI18n } from '../../../i18n';
import { Card, Chip } from '../../../ui/components';
import { createStyles, spacing } from '../../../ui/theme';
import { amountText, parseCell } from '../money';
import { divide, sharesOf } from '../shares';
import type { SavingsView } from '../useSavings';
import { CellRow, useCells } from './AmountCells';
import { FieldLabel, Hint } from './parts';
import { shareText, sharesText } from './shareTexts';

type Shares = Record<string, number>;

const same = (a: Shares, b: Shares | undefined) =>
  !!b && Object.keys({ ...a, ...b }).every((id) => (a[id] ?? 0) === (b[id] ?? 0));

/** Who saves how much of a goal: not fixed, a usual ratio, or any numbers. */
export function SplitFields({
  view,
  value,
  target,
  onChange,
}: {
  view: SavingsView;
  value: Shares | undefined;
  /** To show what everybody's part is. */
  target: number | undefined;
  onChange: (shares: Shares | undefined) => void;
}) {
  const { t, language } = useI18n();
  const styles = useStyles();
  const [start] = useState(value);
  // Someone who left the household may still have a part.
  const people = [...new Set([...view.owners.map(({ id }) => id), ...Object.keys(start ?? {})])];
  const [first, second] = people;
  const usual: Shares[] =
    people.length === 2
      ? [
          { [first]: 1, [second]: 1 },
          { [first]: 1, [second]: 2 },
          { [first]: 2, [second]: 1 },
        ]
      : [Object.fromEntries(people.map((id) => [id, 1]))];
  /** Whoever splits by income does so for more than one goal. */
  const known = [start, ...view.openGoals.map((goal) => sharesOf(goal))].find(
    (shares) => shares && !usual.some((other) => same(other, shares)) && Object.keys(shares).every((id) => people.includes(id)),
  );
  const [other, setOther] = useState(!!value && !usual.some((shares) => same(shares, value)));
  const cells = useCells(
    Object.fromEntries(people.map((id) => [id, known?.[id] ? amountText(known[id] * 100, language) : ''])),
  );
  const typed = (texts: Record<string, string>): Shares =>
    Object.fromEntries(people.map((id) => [id, parseCell(texts[id] ?? '') / 100]));

  if (people.length < 2) return null;
  const shares = value && sharesOf({ shares: value });
  const targets = shares && target ? divide(target, shares) : undefined;
  return (
    <>
      <FieldLabel>{t('savings.split')}</FieldLabel>
      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={t('savings.split')}>
        <Chip
          radio
          label={t('savings.splitNot')}
          selected={!value && !other}
          onPress={() => {
            setOther(false);
            onChange(undefined);
          }}
        />
        {usual.map((ratio, index) => (
          <Chip
            key={index}
            radio
            label={index > 0 ? sharesText(ratio, view) : t(people.length === 2 ? 'savings.splitHalf' : 'savings.splitEqual')}
            selected={!other && same(ratio, value)}
            onPress={() => {
              setOther(false);
              onChange(ratio);
            }}
          />
        ))}
        <Chip
          radio
          label={t('savings.splitOther')}
          selected={other}
          onPress={() => {
            setOther(true);
            onChange(typed(cells.texts));
          }}
        />
      </View>
      {other && (
        <View style={styles.other}>
          <Card>
            {people.map((id) => (
              <CellRow
                key={id}
                cells={{
                  ...cells,
                  set: (cell, text) => {
                    cells.set(cell, text);
                    onChange(typed({ ...cells.texts, [cell]: text }));
                  },
                }}
                id={id}
                title={view.nameOf(id)}
                detail={
                  shares?.[id]
                    ? [shareText(shares, id, view), targets && view.whole(targets[id])].filter(Boolean).join(' · ')
                    : undefined
                }
              />
            ))}
          </Card>
        </View>
      )}
      {other && <Hint bad={!shares && cells.changed}>{t(shares || !cells.changed ? 'savings.splitAny' : 'savings.splitInvalid')}</Hint>}
      {!other && targets && (
        <Hint>
          {Object.keys(targets)
            .map((id) => `${view.nameOf(id)} ${view.whole(targets[id])}`)
            .join(' · ')}
        </Hint>
      )}
      {!value && !other && <Hint>{t('savings.splitText')}</Hint>}
    </>
  );
}

const useStyles = createStyles(() => ({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.s },
  other: { marginTop: spacing.m },
}));
