import type { LinkKind, Sort, TagFilter } from './api';

/** What the list shows; the address bar carries it as ?q=&kind=&tag=&sort=. */
export interface Filters {
  query: string;
  kind: LinkKind | null;
  sort: Sort;
  tag: TagFilter;
}

/** Filters from a query string; unknown values fall back to the defaults. */
export function readFilters(search: string): Filters {
  const params = new URLSearchParams(search);
  const kind = params.get('kind');
  const sort = params.get('sort');
  const tag = params.get('tag') ?? '';
  return {
    query: params.get('q') ?? '',
    kind: kind === 'url' || kind === 'text' || kind === 'file' ? kind : null,
    sort: sort === 'clicks' || sort === 'visited' ? sort : 'created',
    tag: tag === 'untagged' ? 'untagged' : /^[1-9]\d{0,14}$/.test(tag) ? Number(tag) : null,
  };
}

/** The query string for filters, without the defaults. */
export function writeFilters(f: Filters): string {
  const params = new URLSearchParams();
  if (f.query.trim()) params.set('q', f.query);
  if (f.kind) params.set('kind', f.kind);
  if (f.tag !== null) params.set('tag', String(f.tag));
  if (f.sort !== 'created') params.set('sort', f.sort);
  return params.toString();
}

export function sameFilters(a: Filters, b: Filters): boolean {
  return a.query === b.query && a.kind === b.kind && a.sort === b.sort && a.tag === b.tag;
}
