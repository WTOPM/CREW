import {
  decimalToEtaGpsDmsDraft,
  formatEtaGpsShort,
  isValidEtaGpsCoords,
  type EtaGpsCoords,
  type EtaGpsDmsDraft,
} from './eta-gps.util';

/** One waypoint row from ECDIS Route Manager “Excel File (.csv)”. */
export interface EtaRouteCsvPoint {
  /** 1-based row number in the file (after header). */
  index: number;
  name: string;
  lat: number | null;
  lon: number | null;
  course: number | null;
  /** Leg distance TO this point from the previous (NM). First point usually 0/empty. */
  distanceNm: number;
  ttlDistNm: number;
}

export interface EtaRouteCsvParseResult {
  points: EtaRouteCsvPoint[];
  warnings: string[];
}

function parseLocaleNumber(raw: string): number | null {
  const s = String(raw ?? '')
    .trim()
    .replace(/\s+/g, '')
    .replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Degrees + decimal minutes (ECDIS DDM) → decimal degrees, rounded for stable storage. */
export function etaRouteDdmToDecimal(
  degRaw: string,
  minRaw: string,
  hemiRaw: string,
  kind: 'lat' | 'lon',
): number | null {
  const deg = parseLocaleNumber(degRaw);
  const min = parseLocaleNumber(minRaw);
  if (deg == null || min == null) return null;
  if (deg < 0 || min < 0 || min >= 60) return null;
  const hemi = hemiRaw.trim().toUpperCase();
  const abs = deg + min / 60;
  const max = kind === 'lat' ? 90 : 180;
  if (abs > max + 1e-12) return null;
  const negative = kind === 'lat' ? hemi === 'S' : hemi === 'W';
  const value = negative ? -abs : abs;
  // ~0.1 m — matches etaWaypointGpsCoordKey precision.
  const rounded = Math.round(value * 1e6) / 1e6;
  return Number.isFinite(rounded) ? rounded : null;
}

function splitCsvLine(line: string): string[] {
  return line.split(';').map((c) => c.trim());
}

function looksLikeHeader(cells: string[]): boolean {
  const joined = cells.join(';').toUpperCase();
  return joined.includes('NAME') && joined.includes('LAT') && joined.includes('LONG');
}

/**
 * Parse ECDIS Route Manager Excel/CSV export.
 * Columns: Name;LAT;MIN;;LONG;MIN;;Course;Distance;TTL Dist.
 */
export function parseEtaRouteCsv(text: string): EtaRouteCsvParseResult {
  const warnings: string[] = [];
  const raw = String(text ?? '').replace(/^\uFEFF/, '');
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);

  if (!lines.length) {
    return { points: [], warnings: ['CSV is empty'] };
  }

  let start = 0;
  if (looksLikeHeader(splitCsvLine(lines[0]!))) {
    start = 1;
  } else {
    warnings.push('Header row not recognized — treating first row as a waypoint');
  }

  const points: EtaRouteCsvPoint[] = [];
  for (let i = start; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i]!);
    // Need at least name + lat deg/min/hemi + lon deg/min/hemi
    while (cells.length < 10) cells.push('');

    const name = (cells[0] ?? '').trim();
    const lat = etaRouteDdmToDecimal(cells[1] ?? '', cells[2] ?? '', cells[3] ?? '', 'lat');
    const lon = etaRouteDdmToDecimal(cells[4] ?? '', cells[5] ?? '', cells[6] ?? '', 'lon');
    const course = parseLocaleNumber(cells[7] ?? '');
    const distanceNm = parseLocaleNumber(cells[8] ?? '') ?? 0;
    const ttlDistNm = parseLocaleNumber(cells[9] ?? '') ?? 0;

    // Skip totally blank lines
    if (!name && lat == null && lon == null && distanceNm === 0 && ttlDistNm === 0) continue;

    points.push({
      index: points.length + 1,
      name,
      lat,
      lon,
      course,
      distanceNm: distanceNm > 0 ? distanceNm : 0,
      ttlDistNm: ttlDistNm > 0 ? ttlDistNm : 0,
    });
  }

  if (!points.length) {
    warnings.push('No waypoints found in CSV');
  }
  return { points, warnings };
}

/** Round NM to tenths for ETA apply / preview. */
export function roundRouteDistanceTenths(nm: number): number {
  if (!Number.isFinite(nm) || nm <= 0) return 0;
  return Math.round(nm * 10) / 10;
}

/**
 * Sum CSV Distance column for points (fromIndex+1)…toIndex inclusive (1-based).
 * Example: from 1 → to 5 sums distances on points 2,3,4,5.
 * Result rounded to tenths (ETA NM cells).
 */
export function sumRouteDistanceNm(
  points: readonly EtaRouteCsvPoint[],
  fromIndex: number,
  toIndex: number,
): number {
  if (fromIndex < 1 || toIndex <= fromIndex) return 0;
  let sum = 0;
  for (const p of points) {
    if (p.index <= fromIndex) continue;
    if (p.index > toIndex) break;
    sum += p.distanceNm > 0 ? p.distanceNm : 0;
  }
  return roundRouteDistanceTenths(sum);
}

/** App DDM parts for a stored decimal coordinate (read-only table chips). */
export function etaRouteCsvDdmParts(
  value: number | null,
  kind: 'lat' | 'lon',
): EtaGpsDmsDraft | null {
  if (value == null || !Number.isFinite(value)) return null;
  return decimalToEtaGpsDmsDraft(value, kind, 'ddm');
}

export function etaRouteCsvPointCoords(point: EtaRouteCsvPoint): EtaGpsCoords | null {
  if (point.lat == null || point.lon == null) return null;
  return isValidEtaGpsCoords({ lat: point.lat, lon: point.lon })
    ? { lat: point.lat, lon: point.lon }
    : null;
}

export function formatEtaRouteCsvCoord(lat: number | null, lon: number | null): string {
  if (lat == null || lon == null) return '—';
  const coords = etaRouteCsvPointCoords({
    index: 0,
    name: '',
    lat,
    lon,
    course: null,
    distanceNm: 0,
    ttlDistNm: 0,
  });
  return coords ? formatEtaGpsShort(coords) : '—';
}

/** True when two GPS positions differ beyond ~1 m. */
export function etaRouteGpsDiffers(
  a: EtaGpsCoords | null | undefined,
  b: EtaGpsCoords | null | undefined,
  epsilonDeg = 1e-5,
): boolean {
  if (!a || !b) return !!(a || b);
  return Math.abs(a.lat - b.lat) > epsilonDeg || Math.abs(a.lon - b.lon) > epsilonDeg;
}

/**
 * For each leg id in draft order that has a binding, compute NM from previous
 * bound CSV index (or #1 for the first bound leg in the chain).
 * Unbound legs are omitted.
 */
export function computeBoundLegDistancesNm(
  legIdsInOrder: readonly string[],
  bindings: readonly { legId: string; csvIndex: number }[],
  points: readonly EtaRouteCsvPoint[],
): { legId: string; csvIndex: number; distanceNm: number }[] {
  const byLeg = new Map(bindings.map((b) => [b.legId, b.csvIndex]));
  const out: { legId: string; csvIndex: number; distanceNm: number }[] = [];
  let prevIndex = 1;
  let seenBound = false;
  for (const legId of legIdsInOrder) {
    const csvIndex = byLeg.get(legId);
    if (csvIndex == null) continue;
    const from = seenBound ? prevIndex : 1;
    out.push({
      legId,
      csvIndex,
      distanceNm: sumRouteDistanceNm(points, from, csvIndex),
    });
    prevIndex = csvIndex;
    seenBound = true;
  }
  return out;
}

/** CSV waypoint name for a bound leg (empty when unbound / unnamed). */
export function csvBindingPointName(
  points: readonly EtaRouteCsvPoint[],
  bindings: readonly { legId: string; csvIndex: number }[],
  legId: string,
): string {
  const binding = bindings.find((b) => b.legId === legId);
  if (!binding) return '';
  const point = points.find((p) => p.index === binding.csvIndex);
  return String(point?.name ?? '').trim();
}

/**
 * Copy bound CSV point names onto intermediate leg `toLabel`s.
 * Last leg keeps arrival port (not overwritten). No-op without CSV / bindings.
 */
export function applyCsvBindingNamesToLegs<T extends { id: string; toLabel: string }>(
  legs: readonly T[],
  points: readonly EtaRouteCsvPoint[],
  bindings: readonly { legId: string; csvIndex: number }[],
): T[] {
  if (!legs.length || !bindings.length) return [...legs];
  const lastId = legs[legs.length - 1]!.id;
  return legs.map((leg) => {
    if (leg.id === lastId) return leg;
    const name = csvBindingPointName(points, bindings, leg.id);
    if (!name || leg.toLabel === name) return leg;
    return { ...leg, toLabel: name };
  });
}

/** Validate a new binding: csvIndex must be > previous bound index in leg order. */
export function canBindRouteCsvIndex(
  legIdsInOrder: readonly string[],
  bindings: readonly { legId: string; csvIndex: number }[],
  legId: string,
  csvIndex: number,
): { ok: true } | { ok: false; reason: string } {
  if (!Number.isFinite(csvIndex) || csvIndex < 1) {
    return { ok: false, reason: 'CSV point number must be ≥ 1' };
  }
  const legPos = legIdsInOrder.indexOf(legId);
  if (legPos < 0) return { ok: false, reason: 'Unknown ETA leg' };

  const byLeg = new Map(bindings.map((b) => [b.legId, b.csvIndex]));
  let prevBound = 0;
  for (let i = 0; i < legPos; i++) {
    const idx = byLeg.get(legIdsInOrder[i]!);
    if (idx != null) prevBound = idx;
  }
  if (csvIndex <= prevBound) {
    return {
      ok: false,
      reason: `CSV #${csvIndex} must be after previous binding (#${prevBound})`,
    };
  }

  let nextBound = Number.POSITIVE_INFINITY;
  for (let i = legPos + 1; i < legIdsInOrder.length; i++) {
    const idx = byLeg.get(legIdsInOrder[i]!);
    if (idx != null) {
      nextBound = idx;
      break;
    }
  }
  if (csvIndex >= nextBound) {
    return {
      ok: false,
      reason: `CSV #${csvIndex} must be before next binding (#${nextBound})`,
    };
  }
  return { ok: true };
}
