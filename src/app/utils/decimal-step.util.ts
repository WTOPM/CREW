/** Parse a typed decimal. Comma or dot, optional leading minus. */
export function parseDecimalInput(raw: string): number | null {
  const text = String(raw ?? '')
    .trim()
    .replace(',', '.');
  if (!text || text === '-' || text === '.' || text === '-.') return null;
  if (!/^-?\d+(\.\d*)?$/.test(text) && !/^-?\.\d+$/.test(text)) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

export function decimalPlacesOf(value: number): number {
  const text = String(value);
  const dot = text.indexOf('.');
  return dot < 0 ? 0 : text.length - dot - 1;
}

export function decimalPlacesInText(raw: string): number {
  const text = String(raw ?? '')
    .trim()
    .replace(',', '.');
  const dot = text.indexOf('.');
  if (dot < 0) return 0;
  return text.slice(dot + 1).replace(/0+$/, '').length || (text.endsWith('0') ? 1 : 0);
}

/**
 * Add or subtract `step` without binary float drift.
 * Keeps extra decimals already present (8.47 + 0.1 → 8.57).
 */
export function stepDecimalValue(
  raw: string,
  step: number,
  direction: 1 | -1,
  min: number | null = null,
  max: number | null = null,
): string {
  const current = parseDecimalInput(raw);
  const base = current ?? 0;
  const places = Math.max(
    decimalPlacesOf(step),
    current == null ? 0 : Math.max(decimalPlacesInText(raw), decimalPlacesOf(base)),
  );
  const scale = 10 ** places;
  let nextUnits = Math.round(base * scale) + direction * Math.round(step * scale);
  let next = nextUnits / scale;
  if (min != null && next < min) next = min;
  if (max != null && next > max) next = max;
  if (places <= 0) return String(Math.round(next));
  return trimTrailingZeros(next.toFixed(places));
}

function trimTrailingZeros(fixed: string): string {
  if (!fixed.includes('.')) return fixed;
  const trimmed = fixed.replace(/0+$/, '').replace(/\.$/, '');
  return trimmed === '-0' ? '0' : trimmed;
}

/** Step `HH:MM` by whole minutes. Empty or invalid stays unchanged. */
export function stepClockTime(raw: string, direction: 1 | -1, minutes = 1): string | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(raw ?? '').trim());
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh > 23 || mm > 59) return null;
  let total = hh * 60 + mm + direction * minutes;
  total = ((total % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}
