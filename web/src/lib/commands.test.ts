import { describe, expect, it } from 'vitest';
import { fold, matchScore, rankGroups, recentCommands, remember } from './commands';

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

  it('ranks groups by their best match and preserves equal scores within each group', () => {
    const commands = [
      { ...link, group: 'create' },
      { title: 'Files to show', group: 'view' },
      { title: 'Show files only', group: 'view' },
      { title: 'Shortcuts', group: 'view' },
    ];
    const ranked = rankGroups(commands.map(cmd => ({ cmd, score: matchScore('sh', cmd) })));
    expect(ranked.map(g => g.group)).toEqual(['view', 'create']);
    expect(ranked[0].items.map(x => x.title)).toEqual(['Show files only', 'Shortcuts', 'Files to show']);
  });

  it('honors a recent-command boost on otherwise equal matches', () => {
    const ranked = rankGroups([dark, light].map(item => ({
      cmd: { ...item, group: 'theme' }, score: matchScore('theme', item) + (item === light ? 0.5 : 0),
    })));
    expect(ranked[0].items[0].title).toBe(light.title);
  });

  it('excludes search-only commands from both new and persisted recent history', () => {
    const logout = { id: 'sign-out', later: true };
    const safe = { id: 'new-url' };
    expect(remember([safe.id], logout)).toEqual([safe.id]);
    expect(recentCommands(['missing', logout.id, safe.id], [safe, logout])).toEqual([safe]);
    expect(remember(['old', safe.id], safe)).toEqual([safe.id, 'old']);
  });
});
