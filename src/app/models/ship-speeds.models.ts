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
  'fullAstern',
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
  fullAstern: 'FULL ASTERN',
};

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
      foMtH: String(prev?.foMtH ?? '').trim(),
    };
  });
}

/** True when at least one RPM, speed, or FO cell is filled. */
export function shipSpeedTableHasValues(table: ShipSpeedTable): boolean {
  return table.some((row) => row.rpm !== '' || row.speedKn !== '' || row.foMtH !== '');
}

/** Count of rows that have both RPM and speed filled. */
export function shipSpeedTableFilledCount(table: ShipSpeedTable): number {
  return table.filter((row) => row.rpm !== '' && row.speedKn !== '').length;
}
