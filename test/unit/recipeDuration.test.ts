import { describe, expect, it } from 'vitest';
import { formatDuration, minutesFromText, parseDuration, toIsoDuration } from '../../src/modules/recipes/duration';

describe('Total time', () => {
  it('reads ISO 8601 durations as recipe sites specify them', () => {
    expect(parseDuration('PT45M')).toBe(45);
    expect(parseDuration('PT1H15M')).toBe(75);
    expect(parseDuration('PT2H')).toBe(120);
    expect(parseDuration('P0DT1H30M')).toBe(90);
    expect(parseDuration('P1DT0H0M')).toBe(1440);
    expect(parseDuration('PT90M0S')).toBe(90);
    expect(parseDuration('pt1.5h')).toBe(90);
  });

  it('returns nothing for missing, empty and unreadable values', () => {
    for (const value of [undefined, '', 'PT0M', 'P', '45 min', 'soon']) expect(parseDuration(value)).toBeUndefined();
  });

  it('writes minutes as an ISO 8601 duration', () => {
    expect(toIsoDuration(45)).toBe('PT45M');
    expect(toIsoDuration(60)).toBe('PT1H');
    expect(toIsoDuration(75)).toBe('PT1H15M');
    for (const minutes of [5, 45, 60, 75, 600]) expect(parseDuration(toIsoDuration(minutes))).toBe(minutes);
  });

  it('shows minutes and hours', () => {
    expect(formatDuration(45)).toBe('45 min');
    expect(formatDuration(60)).toBe('1 h');
    expect(formatDuration(75)).toBe('1 h 15 min');
  });

  it('reads the form input as minutes, or as hours and minutes', () => {
    expect(minutesFromText(' 45 ')).toBe(45);
    for (const text of ['1:15', '1h15', '1 h 15', '1H 15', '1 15']) expect(minutesFromText(text)).toBe(75);
    expect(minutesFromText('2h')).toBe(120);
    expect(minutesFromText('0:45')).toBe(45);
    for (const text of ['', '0', ':', 'h', '0:00', 'abc', '1.5', '1,5', '1:2:3']) expect(minutesFromText(text)).toBeUndefined();
  });
});
