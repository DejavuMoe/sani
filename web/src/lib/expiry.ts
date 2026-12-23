import { formatDateTime, t, type MessageKey } from './i18n.svelte';

type Preset = 'never' | '1h' | '1d' | '7d' | '30d';

/** A preset is resolved when the link is saved, not when it was picked. */
export type Expiry = { preset: Preset } | { at: string /* datetime-local, local time */ };

const HOUR = 3_600_000;
const durations: Record<Exclude<Preset, 'never'>, number> = {
  '1h': HOUR,
  '1d': 24 * HOUR,
  '7d': 7 * 24 * HOUR,
  '30d': 30 * 24 * HOUR,
};

export const presets: Preset[] = ['never', '1h', '1d', '7d', '30d'];

export function presetLabel(p: Preset): string {
  return t(`expiry.${p}` as MessageKey);
}

/** When a preset ends if the link is saved at `now`; null for "never". */
export function presetEnd(p: Preset, now: number): Date | null {
  return p === 'never' ? null : new Date(now + durations[p]);
}

export function toISO(e: Expiry): string | null {
  if ('preset' in e) return presetEnd(e.preset, Date.now())?.toISOString() ?? null;
  const d = new Date(e.at);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** datetime-local wants "YYYY-MM-DDTHH:mm" in local time. */
export function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromISO(iso: string | null): Expiry {
  return iso ? { at: toLocalInput(new Date(iso)) } : { preset: 'never' };
}

export function expiryLabel(e: Expiry): string {
  if ('preset' in e) return e.preset === 'never' ? presetLabel(e.preset) : t('expiry.in', { span: presetLabel(e.preset) });
  const d = new Date(e.at);
  return Number.isNaN(d.getTime()) ? t('expiry.custom') : t('expiry.until', { date: formatDateTime(d.toISOString()) });
}

export function sameExpiry(a: Expiry, b: Expiry): boolean {
  if ('preset' in a && 'preset' in b) return a.preset === b.preset;
  if ('at' in a && 'at' in b) return a.at === b.at;
  return false;
}

/** Where the custom time editor starts: the time already set, the end of the
 * chosen preset, or this hour tomorrow. A time that has passed can't be
 * applied again, so it starts over too. */
export function customStart(e: Expiry, now = Date.now()): string {
  if ('at' in e && validLocalExpiry(e.at, now)) return e.at;
  const end = 'preset' in e ? presetEnd(e.preset, now) : null;
  if (end) return toLocalInput(end);
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setMinutes(0, 0, 0);
  return toLocalInput(tomorrow);
}

/** Dates as people type them: "2026/1/5", "2026.1.5", "2026年1月5日",
 * "20260105" or full-width digits become "2026-01-05". Anything else comes
 * back trimmed, for validation to reject. */
export function normalizeDate(value: string): string {
  const s = value.normalize('NFKC').trim();
  const m = s.match(/^(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*日?$/) ?? s.match(/^(\d{4})(\d{2})(\d{2})$/);
  return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : s;
}

/** Times as people type them: "9:5", "9.30", "9点30", "930", "0930" or "9"
 * become "HH:mm"; out-of-range values stay for validation to reject. */
export function normalizeTime(value: string): string {
  const s = value.normalize('NFKC').trim();
  const m = s.match(/^(\d{1,2})\s*[:.时点]\s*(\d{1,2})\s*分?$/) ?? s.match(/^(\d{1,2})(\d{2})$/) ?? s.match(/^(\d{1,2})\s*[时点]?$/);
  return m ? `${m[1].padStart(2, '0')}:${(m[2] ?? '0').padStart(2, '0')}` : s;
}

/** Round-trip validation rejects rollover dates and nonexistent local DST times. */
export function validLocalExpiry(value: string, now = Date.now()): boolean {
  const date = new Date(value);
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) && !Number.isNaN(+date) && toLocalInput(date) === value && +date > now;
}
