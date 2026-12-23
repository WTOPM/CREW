import {
  shipSpeedOrderUsesFo,
  type ShipFoCurveRow,
  type ShipSpeedTable,
} from '../models/ship-speeds.models';

export interface ShipFoRpmPoint {
  rpm: number;
  foMtH: number;
}

export interface ShipSpeedRpmPoint {
  speedKn: number;
  rpm: number;
}

export interface InterpolatedNumber {
  value: number;
  exact: boolean;
  clamped: boolean;
}

const AHEAD_ORDER_IDS = new Set([
  'seaSpeed',
  'fullAhead',
  'halfAhead',
  'slowAhead',
  'deadSlowAhead',
]);

export function parseShipDecimal(raw: string | number | null | undefined): number | null {
  const s = String(raw ?? '')
    .trim()
    .replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function formatShipFoMtH(value: number): string {
  if (!Number.isFinite(value)) return '';
  const rounded = Math.round(value * 1000) / 1000;
  return String(rounded);
}

export function formatBunkerMt(value: number): string {
  if (!Number.isFinite(value)) return '';
  return String(Math.round(value));
}

function uniqueByKey(points: ShipFoRpmPoint[]): ShipFoRpmPoint[] {
  const byRpm = new Map<number, number>();
  for (const p of points) byRpm.set(p.rpm, p.foMtH);
  return [...byRpm.entries()]
    .map(([rpm, foMtH]) => ({ rpm, foMtH }))
    .sort((a, b) => a.rpm - b.rpm);
}

/**
 * FO points from the RPM curve and from telegraph rows that already have RPM + FO.
 * Curve rows win when the same RPM is entered twice.
 */
export function collectShipFoRpmPoints(
  speeds: ShipSpeedTable,
  curve: ShipFoCurveRow[],
): ShipFoRpmPoint[] {
  const fromSpeeds: ShipFoRpmPoint[] = [];
  for (const row of speeds) {
    if (!shipSpeedOrderUsesFo(row.id)) continue;
    const rpm = parseShipDecimal(row.rpm);
    const fo = parseShipDecimal(row.foMtH);
    if (rpm == null || fo == null || rpm < 0 || fo < 0) continue;
    fromSpeeds.push({ rpm, foMtH: fo });
  }
  const fromCurve: ShipFoRpmPoint[] = [];
  for (const row of curve) {
    const rpm = parseShipDecimal(row.rpm);
    const fo = parseShipDecimal(row.foMtH);
    if (rpm == null || fo == null || rpm < 0 || fo < 0) continue;
    fromCurve.push({ rpm, foMtH: fo });
  }
  return uniqueByKey([...fromSpeeds, ...fromCurve]);
}

export function collectAheadSpeedRpmPoints(speeds: ShipSpeedTable): ShipSpeedRpmPoint[] {
  const byKn = new Map<number, number>();
  for (const row of speeds) {
    if (!AHEAD_ORDER_IDS.has(row.id)) continue;
    const kn = parseShipDecimal(row.speedKn);
    const rpm = parseShipDecimal(row.rpm);
    if (kn == null || rpm == null || kn <= 0 || rpm < 0) continue;
    byKn.set(kn, rpm);
  }
  return [...byKn.entries()]
    .map(([speedKn, rpm]) => ({ speedKn, rpm }))
    .sort((a, b) => a.speedKn - b.speedKn);
}

function interpolateSorted(
  xs: number[],
  ys: number[],
  x: number,
): InterpolatedNumber | null {
  if (!xs.length || xs.length !== ys.length || !Number.isFinite(x)) return null;
  if (xs.length === 1) {
    return { value: ys[0]!, exact: xs[0] === x, clamped: xs[0] !== x };
  }
  if (x <= xs[0]!) {
    return { value: ys[0]!, exact: x === xs[0], clamped: x < xs[0]! };
  }
  const last = xs.length - 1;
  if (x >= xs[last]!) {
    return { value: ys[last]!, exact: x === xs[last], clamped: x > xs[last]! };
  }
  for (let i = 1; i < xs.length; i++) {
    const x1 = xs[i]!;
    if (x > x1) continue;
    const x0 = xs[i - 1]!;
    const y0 = ys[i - 1]!;
    const y1 = ys[i]!;
    if (x === x1) return { value: y1, exact: true, clamped: false };
    if (x === x0) return { value: y0, exact: true, clamped: false };
    const t = (x - x0) / (x1 - x0);
    return { value: y0 + t * (y1 - y0), exact: false, clamped: false };
  }
  return null;
}

/** Linear FO at RPM. Outside the filled range clamps to the nearest main point. */
export function interpolateShipFoMtH(
  points: ShipFoRpmPoint[],
  rpm: number,
): InterpolatedNumber | null {
  const sorted = uniqueByKey(points);
  return interpolateSorted(
    sorted.map((p) => p.rpm),
    sorted.map((p) => p.foMtH),
    rpm,
  );
}

/** Linear RPM at speed from ahead telegraph rows. */
export function interpolateRpmFromSpeedKn(
  points: ShipSpeedRpmPoint[],
  speedKn: number,
): InterpolatedNumber | null {
  const sorted = [...points].sort((a, b) => a.speedKn - b.speedKn);
  return interpolateSorted(
    sorted.map((p) => p.speedKn),
    sorted.map((p) => p.rpm),
    speedKn,
  );
}

/** FO shown for a curve/telegraph RPM when the user left consumption blank. */
export function resolvedFoMtHForRpm(
  speeds: ShipSpeedTable,
  curve: ShipFoCurveRow[],
  rpmRaw: string,
  typedFo: string,
): { foMtH: string; interpolated: boolean } {
  const typed = typedFo.trim();
  if (typed) return { foMtH: typed, interpolated: false };
  const rpm = parseShipDecimal(rpmRaw);
  if (rpm == null) return { foMtH: '', interpolated: false };
  const hit = interpolateShipFoMtH(collectShipFoRpmPoints(speeds, curve), rpm);
  // Outside the filled RPM range, do not copy the nearest point onto another RPM.
  if (!hit || hit.clamped) return { foMtH: '', interpolated: false };
  return { foMtH: formatShipFoMtH(hit.value), interpolated: !hit.exact };
}
