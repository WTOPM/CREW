import type { EtaImportedRoute } from '../models/eta.models';

/** Working copy of a route WP for P.PLAN §1.25 (editable / hideable). */
export interface PplanWaypointRow {
  id: string;
  /** Original CSV 1-based index. */
  sourceIndex: number;
  name: string;
  lat: number | null;
  lon: number | null;
  course: number | null;
  /**
   * Original CSV leg distance TO this WP from the previous CSV WP (NM).
   * Used when merging legs after hide — total stays stable.
   */
  baseDistanceNm: number;
  /** Hidden rows are skipped in Word; neighbours absorb their base distance. */
  hidden: boolean;
  /**
   * Optional manual override for the *visible* leg distance into this WP
   * (null = auto-sum of base distances since previous visible WP).
   */
  distanceOverrideNm: number | null;
  ukc: string;
  fixingMethod: string;
  /** Minutes — Time Interval Position Fixing. */
  fixIntervalMin: string;
}

/** Visible row ready for UI / Word. */
export interface PplanWaypointVisibleRow extends PplanWaypointRow {
  displayNo: number;
  /** Merged (or overridden) leg distance into this WP. */
  distanceNm: number;
  ttlDistNm: number;
  distanceToGoNm: number;
}

export interface PplanWaypointListState {
  /** Source file name when last synced. */
  sourceName: string;
  syncedAt: string;
  rows: PplanWaypointRow[];
}

export function createEmptyPplanWaypointList(): PplanWaypointListState {
  return { sourceName: '', syncedAt: '', rows: [] };
}

function newRowId(): string {
  return `pwp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function roundNm(n: number, decimals = 3): number {
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

/** Build working rows from ETA Route CSV points (all visible). */
export function syncPplanWaypointRowsFromCsv(
  route: Pick<EtaImportedRoute, 'points' | 'sourceName'> | null | undefined,
): PplanWaypointListState {
  const points = route?.points ?? [];
  const now = new Date().toISOString();
  return {
    sourceName: String(route?.sourceName ?? '').trim(),
    syncedAt: now,
    rows: points.map((p) => ({
      id: newRowId(),
      sourceIndex: p.index,
      name: String(p.name ?? '').trim(),
      lat: p.lat,
      lon: p.lon,
      course: p.course,
      baseDistanceNm: Number.isFinite(p.distanceNm) ? p.distanceNm : 0,
      hidden: false,
      distanceOverrideNm: null,
      ukc: '',
      fixingMethod: '',
      fixIntervalMin: '',
    })),
  };
}

/**
 * Visible chain with merged distances.
 * Hiding WPs folds their `baseDistanceNm` into the next visible leg — route total unchanged
 * (unless the user set distance overrides).
 */
export function computePplanVisibleWaypoints(
  rows: readonly PplanWaypointRow[],
): PplanWaypointVisibleRow[] {
  const visible: PplanWaypointVisibleRow[] = [];
  let pending = 0;
  let ttl = 0;
  let displayNo = 0;

  for (const row of rows) {
    pending += Number.isFinite(row.baseDistanceNm) ? row.baseDistanceNm : 0;
    if (row.hidden) continue;

    displayNo += 1;
    const autoDist = roundNm(pending);
    const dist =
      row.distanceOverrideNm != null && Number.isFinite(row.distanceOverrideNm)
        ? roundNm(row.distanceOverrideNm)
        : autoDist;
    ttl = roundNm(ttl + dist);
    visible.push({
      ...row,
      displayNo,
      distanceNm: dist,
      ttlDistNm: ttl,
      distanceToGoNm: 0,
    });
    pending = 0;
  }

  const total = visible.length ? visible[visible.length - 1]!.ttlDistNm : 0;
  return visible.map((r) => ({
    ...r,
    distanceToGoNm: roundNm(Math.max(0, total - r.ttlDistNm)),
  }));
}

export function pplanWaypointListTotals(rows: readonly PplanWaypointRow[]): {
  totalNm: number;
  visibleCount: number;
  hiddenCount: number;
  totalCount: number;
} {
  const visible = computePplanVisibleWaypoints(rows);
  const totalNm = visible.length ? visible[visible.length - 1]!.ttlDistNm : 0;
  const hiddenCount = rows.filter((r) => r.hidden).length;
  return {
    totalNm,
    visibleCount: visible.length,
    hiddenCount,
    totalCount: rows.length,
  };
}

export function setPplanWaypointHidden(
  rows: readonly PplanWaypointRow[],
  id: string,
  hidden: boolean,
): PplanWaypointRow[] {
  return rows.map((r) => {
    if (r.id !== id) return r;
    // Clearing override when toggling hide keeps totals predictable from base legs.
    return { ...r, hidden, distanceOverrideNm: hidden ? null : r.distanceOverrideNm };
  });
}

export function patchPplanWaypointRow(
  rows: readonly PplanWaypointRow[],
  id: string,
  partial: Partial<
    Pick<
      PplanWaypointRow,
      | 'name'
      | 'lat'
      | 'lon'
      | 'course'
      | 'ukc'
      | 'fixingMethod'
      | 'fixIntervalMin'
      | 'distanceOverrideNm'
    >
  >,
): PplanWaypointRow[] {
  return rows.map((r) => (r.id === id ? { ...r, ...partial } : r));
}

/** Normalize persisted waypoint list (additive). */
export function normalizePplanWaypointList(raw: unknown): PplanWaypointListState {
  const empty = createEmptyPplanWaypointList();
  if (!raw || typeof raw !== 'object') return empty;
  const r = raw as Partial<PplanWaypointListState>;
  const rowsIn = Array.isArray(r.rows) ? r.rows : [];
  const rows: PplanWaypointRow[] = rowsIn.map((item, i) => {
    const x = item && typeof item === 'object' ? (item as Partial<PplanWaypointRow>) : {};
    const lat = x.lat == null || x.lat === ('' as unknown) ? null : Number(x.lat);
    const lon = x.lon == null || x.lon === ('' as unknown) ? null : Number(x.lon);
    const course = x.course == null || x.course === ('' as unknown) ? null : Number(x.course);
    const override =
      x.distanceOverrideNm == null || x.distanceOverrideNm === ('' as unknown)
        ? null
        : Number(x.distanceOverrideNm);
    return {
      id: String(x.id ?? '').trim() || newRowId(),
      sourceIndex: Math.trunc(Number(x.sourceIndex)) || i + 1,
      name: String(x.name ?? '').trim(),
      lat: lat != null && Number.isFinite(lat) ? lat : null,
      lon: lon != null && Number.isFinite(lon) ? lon : null,
      course: course != null && Number.isFinite(course) ? course : null,
      baseDistanceNm: Number.isFinite(Number(x.baseDistanceNm)) ? Number(x.baseDistanceNm) : 0,
      hidden: Boolean(x.hidden),
      distanceOverrideNm: override != null && Number.isFinite(override) ? override : null,
      ukc: String(x.ukc ?? '').trim(),
      fixingMethod: String(x.fixingMethod ?? '').trim(),
      fixIntervalMin: String(x.fixIntervalMin ?? '').trim(),
    };
  });
  return {
    sourceName: String(r.sourceName ?? '').trim(),
    syncedAt: String(r.syncedAt ?? '').trim(),
    rows,
  };
}
