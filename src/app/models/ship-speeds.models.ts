/** Engine telegraph / sea-speed table — filled once per vessel in Settings. */

export const SHIP_SPEED_ORDER_IDS = [
  'seaSpeed',
  'fullAhead',
  'halfAhead',
  'slowAhead',
  'deadSlowAhead',
  'stop',
  'deadSlowAstern',
  'slowAstern',
  'halfAstern',
] as const;

export type ShipSpeedOrderId = (typeof SHIP_SPEED_ORDER_IDS)[number];

export const SHIP_SPEED_ORDER_LABELS: Record<ShipSpeedOrderId, string> = {
  seaSpeed: 'SEA SPEED',
  fullAhead: 'FULL AHEAD',
  halfAhead: 'HALF AHEAD',
  slowAhead: 'SLOW AHEAD',
  deadSlowAhead: 'DEAD SLOW AHEAD',
  stop: 'STOP',
  deadSlowAstern: 'DEAD SLOW ASTERN',
  slowAstern: 'SLOW ASTERN',
  halfAstern: 'HALF ASTERN',
};

const FO_ORDER_IDS = new Set<string>([
  'seaSpeed',
  'fullAhead',
  'halfAhead',
  'slowAhead',
  'deadSlowAhead',
  'stop',
]);

/** Ahead and stop carry FO. Astern is RPM and speed only. */
export function shipSpeedOrderUsesFo(id: string): boolean {
  return FO_ORDER_IDS.has(id);
}

export interface ShipSpeedRow {
  id: ShipSpeedOrderId;
  /** Display label (fixed; kept on the row for readable JSON). */
  label: string;
  rpm: string;
  speedKn: string;
  /** FO consumption ME+AE, mt/h (user-filled). */
  foMtH: string;
}

export type ShipSpeedTable = ShipSpeedRow[];

export function createDefaultShipSpeedTable(): ShipSpeedTable {
  return SHIP_SPEED_ORDER_IDS.map((id) => ({
    id,
    label: SHIP_SPEED_ORDER_LABELS[id],
    rpm: '',
    speedKn: '',
    foMtH: '',
  }));
}

export function normalizeShipSpeedTable(raw: unknown): ShipSpeedTable {
  const byId = new Map<string, Partial<ShipSpeedRow>>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const row = item as Partial<ShipSpeedRow>;
      const id = String(row.id ?? '').trim();
      if (!id) continue;
      byId.set(id, row);
    }
  } else if (raw && typeof raw === 'object') {
    // Tolerate a map keyed by order id.
    for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue;
      byId.set(id, value as Partial<ShipSpeedRow>);
    }
  }

  return SHIP_SPEED_ORDER_IDS.map((id) => {
    const prev = byId.get(id);
    return {
      id,
      label: SHIP_SPEED_ORDER_LABELS[id],
      rpm: String(prev?.rpm ?? '').trim(),
      speedKn: String(prev?.speedKn ?? '').trim(),
      foMtH: shipSpeedOrderUsesFo(id) ? String(prev?.foMtH ?? '').trim() : '',
    };
  });
}

/** True when at least one RPM, speed, or FO cell is filled. */
export function shipSpeedTableHasValues(table: ShipSpeedTable): boolean {
  return table.some((row) => row.rpm !== '' || row.speedKn !== '' || row.foMtH !== '');
}

/** Count of rows that have both RPM and speed filled. */
export function shipSpeedTableFilledCount(table: ShipSpeedTable): number {
  const ids = new Set<string>(SHIP_SPEED_ORDER_IDS);
  return table.filter((row) => ids.has(row.id) && row.rpm !== '' && row.speedKn !== '').length;
}

/** One ME RPM → FO (ME+AE) point. Empty FO means “interpolate from neighbours”. */
export interface ShipFoCurveRow {
  id: string;
  rpm: string;
  foMtH: string;
}

export function createShipFoCurveRow(partial?: Partial<ShipFoCurveRow>): ShipFoCurveRow {
  return {
    id: String(partial?.id ?? '').trim() || newShipFoCurveId(),
    rpm: String(partial?.rpm ?? '').trim(),
    foMtH: String(partial?.foMtH ?? '').trim(),
  };
}

export function newShipFoCurveId(): string {
  return `fo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** Stable snapshot of the speed table and FO curve, for “changed since open” checks. */
export function shipSpeedsFingerprint(
  speeds: ShipSpeedTable,
  curve: readonly ShipFoCurveRow[],
): string {
  return JSON.stringify({
    speeds: speeds.map((row) => ({
      id: row.id,
      rpm: row.rpm,
      speedKn: row.speedKn,
      foMtH: row.foMtH,
    })),
    curve: curve.map((row) => ({ id: row.id, rpm: row.rpm, foMtH: row.foMtH })),
  });
}

/** Additive: keep user RPM / FO rows; drop garbage. Empty curve is valid. */
export function normalizeShipFoCurve(raw: unknown): ShipFoCurveRow[] {
  if (!Array.isArray(raw)) return [];
  const out: ShipFoCurveRow[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const row = createShipFoCurveRow(item as Partial<ShipFoCurveRow>);
    if (seen.has(row.id)) row.id = newShipFoCurveId();
    seen.add(row.id);
    out.push(row);
  }
  return out;
}
