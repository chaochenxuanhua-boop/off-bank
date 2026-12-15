/**
 * ローカルタイムゾーン基準の日付ユーティリティ
 * すべての境界は端末ローカル時間の0時。
 */

export function toLocalDateKey(input: Date | number): string {
  const d = typeof input === 'number' ? new Date(input) : input;
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseLocalDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const d = parseLocalDateKey(dateKey);
  d.setDate(d.getDate() + deltaDays);
  return toLocalDateKey(d);
}

/**
 * 指定日を含む週の月曜日の YYYY-MM-DD を返す
 */
export function getMondayDateKey(input: Date | number | string): string {
  const d =
    typeof input === 'string'
      ? parseLocalDateKey(input)
      : typeof input === 'number'
        ? new Date(input)
        : new Date(input.getTime());
  const localMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dayOfWeek = localMidnight.getDay(); // 0=Sun, 1=Mon, ...
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  localMidnight.setDate(localMidnight.getDate() + diffToMonday);
  return toLocalDateKey(localMidnight);
}

/**
 * 2つの YYYY-MM-DD の日数差 (b - a) を返す（DSTに強いUTC換算）
 */
export function diffDaysBetweenKeys(aKey: string, bKey: string): number {
  const [ay, am, ad] = aKey.split('-').map(Number);
  const [by, bm, bd] = bKey.split('-').map(Number);
  const aUtc = Date.UTC(ay, am - 1, ad);
  const bUtc = Date.UTC(by, bm - 1, bd);
  return Math.round((bUtc - aUtc) / 86_400_000);
}

export function formatTimeJP(ms: number): string {
  const d = new Date(ms);
  return `${d.getHours()}時${String(d.getMinutes()).padStart(2, '0')}分`;
}

export function formatTimeShort(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function formatDateTimeLocal(ms: number): string {
  return `${toLocalDateKey(ms)} ${formatTimeShort(ms)}`;
}

export function formatShortDate(dateKey: string): string {
  const [, m, d] = dateKey.split('-').map(Number);
  return `${m}/${d}`;
}

export function formatHoursDecimal(minutes: number): string {
  const hours = minutes / 60;
  const rounded = Math.round(hours * 10) / 10;
  return `${rounded.toFixed(1)}h`;
}

export function formatMinutesAsHoursAndMin(totalMin: number): string {
  const safe = Math.max(0, Math.floor(totalMin));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}分`;
  if (m === 0) return `${h}時間`;
  return `${h}時間${m}分`;
}

export function formatMinutesAsHourFloat(totalMin: number): string {
  const hours = Math.max(0, totalMin) / 60;
  if (hours < 1) {
    return `${Math.floor(Math.max(0, totalMin))}分`;
  }
  const rounded = Math.round(hours * 10) / 10;
  return `${rounded}時間`;
}

export function isValidDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}
