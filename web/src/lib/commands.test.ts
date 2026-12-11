import { describe, expect, it } from 'vitest';
import { fold, matchScore, rank } from './commands';

const dark = { title: 'Theme: Dark', keywords: '主题 深色 appearance' };
const light = { title: 'Theme: Light', keywords: '主题 浅色 appearance' };
const link = { title: 'New short link', keywords: '新建短链接 create url shorten' };

describe('command matching', () => {
  it('folds case, width and spaces', () => {
    expect(fold('  ＤＡＲＫ   Mode ')).toBe('dark mode');
  });

  it.each(['dark', 'DARK', 'ｄａｒｋ', 'theme dark', 'dark theme', 'th dk', 'thdk', '深色'])('finds the dark theme from %j', (query) => {
    expect(matchScore(query, dark)).toBeGreaterThan(0);
  });

  it('rejects a query when any word is missing', () => {
    expect(matchScore('dark light', dark)).toBe(0);
    expect(matchScore('zzz', dark)).toBe(0);
  });

  it('does not match keywords loosely', () => {
    // "ae" is a subsequence of the keywords but not a word in them.
    expect(matchScore('ae', { title: 'Sign out', keywords: 'session leave' })).toBe(0);
  });

  it('matches Chinese input with characters left out', () => {
    expect(matchScore('新建链接', { title: '新建短链接' })).toBeGreaterThan(0);
  });

  it('ranks title prefixes above keyword matches and keeps ties in order', () => {
    const ranked = rank('sh', [link, dark, { title: 'Show files only', keywords: '' }, { title: 'Shortcuts' }]);
    expect(ranked.map((x) => x.title)).toEqual(['Show files only', 'Shortcuts', 'New short link']);
    expect(rank('', [dark, light])).toEqual([dark, light]);
  });

  it('lets a boost reorder equal matches', () => {
    expect(rank('theme', [dark, light], (x) => (x === light ? 1 : 0))[0]).toBe(light);
  });
});
