import { describe, expect, it } from 'vitest';
import { readFilters, sameFilters, writeFilters } from './filters';

describe('list filters in the address bar', () => {
  it('round-trips every filter', () => {
    const f = { query: 'docs & more', kind: 'text', sort: 'visited', tag: 12 } as const;
    expect(readFilters(writeFilters(f))).toEqual(f);
    expect(readFilters(writeFilters({ ...f, tag: 'untagged' })).tag).toBe('untagged');
  });

  it('leaves defaults out of the URL', () => {
    expect(writeFilters({ query: '  ', kind: null, sort: 'created', tag: null })).toBe('');
  });

  it('ignores values it does not know', () => {
    expect(readFilters('?kind=video&sort=random&tag=0&q=')).toEqual({ query: '', kind: null, sort: 'created', tag: null });
    expect(readFilters('?tag=abc').tag).toBeNull();
    expect(readFilters('?tag=1e3').tag).toBeNull();
  });

  it('compares filters by value', () => {
    expect(sameFilters(readFilters('?kind=url'), readFilters('kind=url'))).toBe(true);
    expect(sameFilters(readFilters('?kind=url'), readFilters('?kind=file'))).toBe(false);
  });
});
