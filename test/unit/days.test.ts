import { describe, expect, it } from 'vitest';
import { addDays, addMonths, dayOf, relativeDay, shortDay, weeksOf } from '../../src/lib/days';

describe('days', () => {
  it('are those of the device, at any time of the day', () => {
    expect(dayOf(new Date(2026, 11, 31, 0, 0))).toBe('2026-12-31');
    expect(dayOf(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
  });

  it('are added across months, years and daylight saving time', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-03-27', 2)).toBe('2027-03-29');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    // Not March 3rd, because February has no 31st.
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-01');
    expect(addMonths('2027-01-31', -1)).toBe('2026-12-01');
  });

  it('are arranged in weeks from Monday to Sunday', () => {
    const january = weeksOf('2027-01-15');
    expect(january).toHaveLength(5);
    // Starts on a Friday.
    expect(january[0]).toEqual([undefined, undefined, undefined, undefined, '2027-01-01', '2027-01-02', '2027-01-03']);
    expect(january[4]).toEqual([...Array.from({ length: 7 }, (_, i) => `2027-01-${25 + i}`)]);
    expect(weeksOf('2027-02-01').flat()).toHaveLength(28);
    expect(weeksOf('2027-05-01')).toHaveLength(6);
  });

  it('are named by how close they are', () => {
    const name = (day: string, language: 'en' | 'de' = 'en') => relativeDay(day, '2026-12-27', language);
    expect(name('2026-12-27')).toBe('Today');
    expect(name('2026-12-28')).toBe('Tomorrow');
    expect(name('2026-12-26')).toBe('Yesterday');
    expect(name('2026-12-28', 'de')).toBe('Morgen');
    expect(name('2027-01-08')).toMatch(/^Fri,? 8 Jan$/);
    expect(name('2027-01-08', 'de')).toMatch(/^Fr\.?, 8\. Jan\.?$/);
  });

  it('have a year if they are far away', () => {
    expect(shortDay('2027-12-27', '2026-12-27', 'en')).toBe('27 Dec 2027');
  });
});
