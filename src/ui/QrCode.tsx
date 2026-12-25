import createQrCode from 'qrcode-generator';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

/** The border that scanners need, in modules. */
const QUIET_ZONE = 4;

interface Run {
  row: number;
  start: number;
  length: number;
}

/** Neighboring dark modules of a row as one rectangle. */
function darkRuns(value: string): { size: number; runs: Run[] } {
  const code = createQrCode(0, 'M');
  code.addData(value);
  code.make();
  const size = code.getModuleCount();
  const runs: Run[] = [];
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      if (!code.isDark(row, column)) continue;
      const start = column;
      while (column + 1 < size && code.isDark(row, column + 1)) column++;
      runs.push({ row, start, length: column - start + 1 });
    }
  }
  return { size, runs };
}

/** Always dark on white, also in dark mode: many cameras cannot read it the other way round. */
export const QrCode = memo(function QrCode({ value, label, width = 216 }: { value: string; label: string; width?: number }) {
  const { size, runs } = darkRuns(value);
  // Whole pixels, otherwise there would be thin lines between the rows.
  const unit = Math.max(1, Math.floor(width / (size + 2 * QUIET_ZONE)));
  return (
    <View style={[styles.code, { padding: QUIET_ZONE * unit }]} accessible accessibilityRole="image" accessibilityLabel={label}>
      <View style={{ width: size * unit, height: size * unit }}>
        {runs.map(({ row, start, length }) => (
          <View
            key={`${row}:${start}`}
            style={[styles.run, { top: row * unit, left: start * unit, width: length * unit, height: unit }]}
          />
        ))}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  code: { backgroundColor: '#FFFFFF', borderRadius: 12 },
  run: { position: 'absolute', backgroundColor: '#000000' },
});
