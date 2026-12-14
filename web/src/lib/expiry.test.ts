import { describe, expect, it } from 'vitest';
import { fromISO, normalizeDate, normalizeTime, sameExpiry, toISO, toLocalInput, validLocalExpiry } from './expiry';

describe('expiry', () => {
  it('rejects malformed, rolled-over and past local dates before applying them', () => {
    const now = +new Date(2028, 0, 1);
    expect(validLocalExpiry('2028-02-29T12:30', now)).toBe(true);
    for (const value of ['2027-02-29T12:30', '2028-02-30T12:30', '2028-02-29T24:00', '2028-13-01T12:30', '2028-02-29T12:60', '2028-02-29', '2028-02-29T12:30Z', '2028-01-01T00:00']) {
      expect(validLocalExpiry(value, now), value).toBe(false);
    }
  });
  it('resolves presets when saved', () => {
    const before = Date.now();
    const iso = toISO({ preset: '1d' })!;
    const ms = Date.parse(iso) - before;
    expect(ms).toBeGreaterThanOrEqual(86_400_000 - 50);
    expect(ms).toBeLessThan(86_400_000 + 1000);
    expect(toISO({ preset: 'never' })).toBeNull();
  });

  it('round-trips a stored time through the picker', () => {
    const d = new Date(2026, 9, 1, 14, 30);
    const e = fromISO(d.toISOString());
    expect(e).toEqual({ at: toLocalInput(d) });
    expect(toISO(e)).toBe(d.toISOString());
    expect(sameExpiry(fromISO(null), { preset: 'never' })).toBe(true);
  });
});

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
