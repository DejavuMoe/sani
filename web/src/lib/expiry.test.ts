import { describe, expect, it } from 'vitest';
import { normalizeDate, normalizeTime, validLocalExpiry } from './expiry';

describe('forgiving date and time entry', () => {
  it.each([
    ['2026-01-05', '2026-01-05'],
    ['2026/1/5', '2026-01-05'],
    ['2026.1.5', '2026-01-05'],
    ['2026年1月5日', '2026-01-05'],
    ['２０２６－０１－０５', '2026-01-05'],
    ['20260105', '2026-01-05'],
    [' 2026 / 12 / 31 ', '2026-12-31'],
  ])('reads the date %j', (typed, date) => {
    expect(normalizeDate(typed)).toBe(date);
  });

  it.each([
    ['09:30', '09:30'],
    ['9:5', '09:05'],
    ['9.30', '09:30'],
    ['9：30', '09:30'],
    ['9点30分', '09:30'],
    ['930', '09:30'],
    ['0930', '09:30'],
    ['9', '09:00'],
    ['21点', '21:00'],
  ])('reads the time %j', (typed, time) => {
    expect(normalizeTime(typed)).toBe(time);
  });

  it('leaves what it cannot read for validation to reject', () => {
    expect(normalizeDate('next friday')).toBe('next friday');
    expect(normalizeTime('25:99')).toBe('25:99');
    expect(validLocalExpiry(`${normalizeDate('2032-02-30')}T${normalizeTime('12:00')}`, 0)).toBe(false);
    expect(validLocalExpiry(`${normalizeDate('2032/2/29')}T${normalizeTime('930')}`, 0)).toBe(true);
  });
});
