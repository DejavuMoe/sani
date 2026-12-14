import { afterEach, describe, expect, it } from 'vitest';
import { formatCompact, formatRelative, i18n, t } from './i18n.svelte';

afterEach(() => {
  i18n.lang = 'zh';
});

describe('t', () => {
  it('interpolates and picks English plurals', () => {
    i18n.lang = 'en';
    expect(t('chart.clicks', { n: 1 })).toBe('1 visit');
    expect(t('chart.clicks', { n: 1234 })).toBe('1,234 visits');
    expect(t('list.spark', { n: 1 })).toBe('1 visit in the last 14 days');
    expect(t('list.spark', { n: 2 })).toBe('2 visits in the last 14 days');
    i18n.lang = 'zh';
    expect(t('chart.clicks', { n: 1234 })).toBe('1,234 次');
  });
});

describe('formatRelative', () => {
  const now = Date.parse('2026-09-28T12:00:00Z');

  it('never shows a past event in the future', () => {
    i18n.lang = 'en';
    // A fresh server timestamp slightly ahead of a stale clock.
    expect(formatRelative(new Date(Date.now() + 20_000).toISOString(), now)).toBe('just now');
  });

  it('switches to a date after a month', () => {
    i18n.lang = 'en';
    const old = '2026-07-01T08:00:00Z';
    expect(formatRelative(old, Date.parse('2026-09-28T12:00:00Z'))).toMatch(/Jul/);
  });
});

describe('formatCompact', () => {
  it('keeps exact numbers below 100k', () => {
    i18n.lang = 'en';
    expect(formatCompact(99_999)).toBe('99,999');
    expect(formatCompact(1_250_000)).toBe('1.3M');
  });
});
