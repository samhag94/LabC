/** Swedish number, distance and date formats, independent of the phone's language. */

const MONTHS = [
  'januari', 'februari', 'mars', 'april', 'maj', 'juni',
  'juli', 'augusti', 'september', 'oktober', 'november', 'december',
];

const decimal = (value: number): string => value.toFixed(1).replace('.', ',');

/** "340 m" or "2,4 km". */
export function formatDistance(meters: number): string {
  if (meters < 995) return `${Math.round(meters / 5) * 5} m`;
  return meters < 9950 ? `${decimal(meters / 1000)} km` : `${Math.round(meters / 1000)} km`;
}

/** "12 345", with a space that never breaks the line. */
export function formatCount(value: number): string {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+$)/g, '\u00A0');
}

/**
 * A share from 0 to 1 as "0,4 %" or "37 %". Something that has been started
 * never reads as 0 %, and something unfinished never as 100 %.
 */
export function formatPercent(share: number): string {
  const percent = share * 100;
  if (percent <= 0) return '0\u00A0%';
  if (percent < 0.1) return '<0,1\u00A0%';
  if (percent < 9.95) return `${decimal(percent)}\u00A0%`;
  return `${share >= 1 ? 100 : Math.min(99, Math.round(percent))}\u00A0%`;
}

/** "21 december 2026" in the phone's time zone. */
export function formatDate(iso: string): string {
  const date = new Date(iso);
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

/** The calendar day in the phone's time zone, "2026-12-21". */
export function localDay(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
