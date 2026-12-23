import { describe, expect, it } from 'vitest';
import { i18n } from './i18n.svelte';
import { customStart, expiryLabel, fromISO, normalizeDate, normalizeTime, presetEnd, sameExpiry, toISO, toLocalInput, validLocalExpiry } from './expiry';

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

describe('the custom time editor starts from what is set', () => {
  const now = +new Date(2026, 11, 31, 22, 19, 40);

  it('offers this hour tomorrow when nothing is set', () => {
    expect(customStart({ preset: 'never' }, now)).toBe('2027-01-01T22:00');
  });

  it('continues from the end of the chosen preset', () => {
    expect(customStart({ preset: '1h' }, now)).toBe('2026-12-31T23:19');
    expect(customStart({ preset: '7d' }, now)).toBe('2027-01-07T22:19');
    expect(presetEnd('never', now)).toBeNull();
  });

  it('keeps a coming time and replaces one that has passed', () => {
    expect(customStart({ at: '2032-02-29T09:07' }, now)).toBe('2032-02-29T09:07');
    expect(customStart({ at: '2026-12-01T09:07' }, now)).toBe('2027-01-01T22:00');
  });

  it('labels a preset as time from now', () => {
    i18n.lang = 'zh';
    expect(expiryLabel({ preset: 'never' })).toBe('不过期');
    expect(expiryLabel({ preset: '7d' })).toBe('7 天后');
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
