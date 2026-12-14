/*
 * Matching for the command palette. It forgives case, full-width input,
 * word order and missing letters, so "DARK", "ｄａｒｋ", "theme dark" and
 * "thdk" all find the dark theme; each command also carries the other
 * language's words, so either language finds it.
 */

export interface Searchable {
  title: string;
  /** Extra words that should find the item but are not shown. */
  keywords?: string;
}

const RECENT_KEY = 'sani.recentCommands';
const RECENT_MAX = 5;

/** Fold width, case and runs of spaces so equivalent input compares equal. */
export function fold(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** How well one query token matches folded text; 0 when it does not. */
function tokenScore(token: string, text: string, loose: boolean): number {
  const at = text.indexOf(token);
  if (at === 0) return 4;
  if (at > 0) return /[\s/·:：\-_.]/.test(text[at - 1]) ? 3 : 2;
  if (!loose || token.length < 2) return 0;
  // Every character in order ("nwlk" → "new link") is the loosest match.
  const chars = Array.from(token);
  let i = 0;
  for (const ch of text) if (ch === chars[i] && ++i === chars.length) return 1;
  return 0;
}

/** Score a query against an item; 0 means it does not match. */
export function matchScore(query: string, item: Searchable): number {
  const q = fold(query);
  if (!q) return 1;
  const title = fold(item.title);
  const keywords = fold(item.keywords ?? '');
  let total = title.startsWith(q) ? 2 : 0;
  for (const token of q.split(' ')) {
    const best = Math.max(tokenScore(token, title, true), tokenScore(token, keywords, false) * 0.75);
    if (!best) return 0;
    total += best;
  }
  return total;
}

/** Groups follow their best match; within a group, the best comes first. */
export function rankGroups<T extends { group: string }>(scored: { cmd: T; score: number }[]) {
  const byGroup = new Map<T['group'], typeof scored>();
  for (const entry of scored) {
    const list = byGroup.get(entry.cmd.group) ?? [];
    list.push(entry);
    byGroup.set(entry.cmd.group, list);
  }
  return [...byGroup]
    .map(([group, list]) => ({ group, list: list.sort((a, b) => b.score - a.score) }))
    .sort((a, b) => b.list[0].score - a.list[0].score)
    .map(({ group, list }) => ({ group, items: list.map((x) => x.cmd) }));
}

type CommandRef = { id: string; later?: boolean };

export function recentCommands<T extends CommandRef>(recent: string[], commands: T[]): T[] {
  const byId = new Map(commands.map(c => [c.id, c]));
  return recent.map(id => byId.get(id)).filter((c): c is T => !!c && !c.later);
}

/** Recently run command IDs, newest first. */
export function readRecent(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string').slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

/** Move a command to the front of the recent list and return the new list. */
export function remember(recent: string[], { id, later }: CommandRef): string[] {
  if (later) return recent;
  const next = [id, ...recent.filter((x) => x !== id)].slice(0, RECENT_MAX);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable */
  }
  return next;
}
