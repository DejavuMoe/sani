/** A count as people type it: full-width digits and thousands separators
 * ("1,000", "1 000", "1_000", "１０") read as plain digits. Other text is
 * returned trimmed, for validation to reject. */
export function normalizeCount(value: string): string {
  const text = value.normalize('NFKC').trim();
  return /^\d{1,3}([,_' ]\d{3})+$/.test(text) ? text.replace(/[,_' ]/g, '') : text;
}

export function validMaxClicks(value: string): boolean {
  const text = normalizeCount(value);
  if (!text) return true;
  const limit = Number(text);
  return /^[1-9]\d*$/.test(text) && Number.isSafeInteger(limit) && limit <= 1_000_000_000_000;
}
