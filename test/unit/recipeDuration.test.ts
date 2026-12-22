import { describe, expect, it } from 'vitest';
import { formatDuration, minutesFromText, parseDuration, toIsoDuration } from '../../src/modules/recipes/duration';

describe('Gesamtzeit', () => {
  it('liest ISO-8601-Dauern, wie Rezeptseiten sie angeben', () => {
    expect(parseDuration('PT45M')).toBe(45);
    expect(parseDuration('PT1H15M')).toBe(75);
    expect(parseDuration('PT2H')).toBe(120);
    expect(parseDuration('P0DT1H30M')).toBe(90);
    expect(parseDuration('P1DT0H0M')).toBe(1440);
    expect(parseDuration('PT90M0S')).toBe(90);
    expect(parseDuration('pt1.5h')).toBe(90);
  });

  it('liefert für fehlende, leere und unlesbare Angaben nichts', () => {
    for (const value of [undefined, '', 'PT0M', 'P', '45 min', 'bald']) expect(parseDuration(value)).toBeUndefined();
  });

  it('schreibt Minuten als ISO-8601-Dauer', () => {
    expect(toIsoDuration(45)).toBe('PT45M');
    expect(toIsoDuration(60)).toBe('PT1H');
    expect(toIsoDuration(75)).toBe('PT1H15M');
    for (const minutes of [5, 45, 60, 75, 600]) expect(parseDuration(toIsoDuration(minutes))).toBe(minutes);
  });

  it('zeigt Minuten und Stunden', () => {
    expect(formatDuration(45)).toBe('45 min');
    expect(formatDuration(60)).toBe('1 h');
    expect(formatDuration(75)).toBe('1 h 15 min');
  });

  it('liest die Eingabe im Formular als ganze Minuten', () => {
    expect(minutesFromText(' 45 ')).toBe(45);
    for (const text of ['', '0', 'abc', '1,5']) expect(minutesFromText(text)).toBeUndefined();
  });
});
