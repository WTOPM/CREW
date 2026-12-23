import type {
  PplanBridgeFeature,
  PplanLatLon,
  PplanReportingFeature,
  PplanRouteBridgeHit,
  PplanRouteFeatureCatalog,
  PplanRouteMatchPoint,
  PplanRouteReportingHit,
} from '../models/pplan-route-features.models';
import { PPLAN_PASSAGE_CAPS } from '../models/pplan.models';
import {
  formatPplanReportingCoords,
  formatPplanReportingPosition,
} from './pplan-reporting-position.util';

/** Snap a calculated point to a CSV waypoint when the waypoint is this close. */
export const PPLAN_ROUTE_SNAP_NM = 0.6;

const EARTH_NM = 3440.065;

function rad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function pplanDistanceNm(a: PplanLatLon, b: PplanLatLon): number {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_NM * Math.asin(Math.min(1, Math.sqrt(s)));
}

function toLocal(origin: PplanLatLon, point: PplanLatLon): { x: number; y: number } {
  const x = rad(point.lon - origin.lon) * Math.cos(rad(origin.lat)) * EARTH_NM;
  const y = rad(point.lat - origin.lat) * EARTH_NM;
  return { x, y };
}

function segmentIntersection(
  a: PplanLatLon,
  b: PplanLatLon,
  c: PplanLatLon,
  d: PplanLatLon,
): { point: PplanLatLon; t: number } | null {
  const den = (a.lon - b.lon) * (c.lat - d.lat) - (a.lat - b.lat) * (c.lon - d.lon);
  if (Math.abs(den) < 1e-12) return null;
  const t = ((a.lon - c.lon) * (c.lat - d.lat) - (a.lat - c.lat) * (c.lon - d.lon)) / den;
  const u = ((a.lon - c.lon) * (a.lat - b.lat) - (a.lat - c.lat) * (a.lon - b.lon)) / den;
  if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null;
  const clamped = Math.min(1, Math.max(0, t));
  return {
    t: clamped,
    point: {
      lat: a.lat + (b.lat - a.lat) * clamped,
      lon: a.lon + (b.lon - a.lon) * clamped,
    },
  };
}

function pointInRing(point: PplanLatLon, ring: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const yi = ring[i]![0];
    const xi = ring[i]![1];
    const yj = ring[j]![0];
    const xj = ring[j]![1];
    const crosses =
      yi > point.lat !== yj > point.lat &&
      point.lon < ((xj - xi) * (point.lat - yi)) / (yj - yi) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

function polygonEntry(
  ring: Array<[number, number]>,
  points: readonly PplanRouteMatchPoint[],
): { point: PplanLatLon; alongNm: number } | null {
  if (ring.length < 3 || points.length < 2) return null;
  let along = 0;
  for (let i = 1; i < points.length; i++) {
    const start = points[i - 1]!;
    const end = points[i]!;
    const leg = pplanDistanceNm(start, end);
    const startIn = pointInRing(start, ring);
    const endIn = pointInRing(end, ring);
    if (!startIn && endIn) {
      let best: { point: PplanLatLon; t: number } | null = null;
      for (let e = 0; e < ring.length; e++) {
        const c = ring[e]!;
        const d = ring[(e + 1) % ring.length]!;
        const hit = segmentIntersection(
          start,
          end,
          { lat: c[0], lon: c[1] },
          { lat: d[0], lon: d[1] },
        );
        if (!hit) continue;
        if (!best || hit.t < best.t) best = hit;
      }
      const point = best?.point ?? end;
      const t = best?.t ?? 1;
      return { point, alongNm: along + leg * t };
    }
    along += leg;
  }
  return null;
}

function lineEntry(
  feature: Extract<PplanReportingFeature, { kind: 'lines' }>,
  points: readonly PplanRouteMatchPoint[],
): { point: PplanLatLon; alongNm: number } | null {
  let along = 0;
  let best: { point: PplanLatLon; alongNm: number } | null = null;
  for (let i = 1; i < points.length; i++) {
    const start = points[i - 1]!;
    const end = points[i]!;
    const leg = pplanDistanceNm(start, end);
    for (const line of feature.lines) {
      const hit = segmentIntersection(
        start,
        end,
        { lat: line.a[0], lon: line.a[1] },
        { lat: line.b[0], lon: line.b[1] },
      );
      if (!hit) continue;
      const ok =
        (line.enter === 'eastbound' && end.lon > start.lon) ||
        (line.enter === 'westbound' && end.lon < start.lon) ||
        (line.enter === 'northbound' && end.lat > start.lat) ||
        (line.enter === 'southbound' && end.lat < start.lat);
      if (!ok) continue;
      const alongNm = along + leg * hit.t;
      if (!best || alongNm < best.alongNm) best = { point: hit.point, alongNm };
    }
    along += leg;
  }
  return best;
}

function nearestWaypoint(
  point: PplanLatLon,
  points: readonly PplanRouteMatchPoint[],
): PplanRouteMatchPoint | null {
  let best: PplanRouteMatchPoint | null = null;
  let bestNm = PPLAN_ROUTE_SNAP_NM;
  for (const wp of points) {
    const nm = pplanDistanceNm(point, wp);
    if (nm <= bestNm) {
      best = wp;
      bestNm = nm;
    }
  }
  return best;
}

function positionFor(
  point: PplanLatLon,
  points: readonly PplanRouteMatchPoint[],
): string {
  const wp = nearestWaypoint(point, points);
  if (wp) {
    return formatPplanReportingPosition(wp.index, formatPplanReportingCoords(wp.lat, wp.lon));
  }
  return formatPplanReportingCoords(point.lat, point.lon);
}

function clearanceMetres(value: string): number | null {
  const nums = [...String(value || '').matchAll(/(\d+(?:\.\d+)?)/g)].map((m) => Number(m[1]));
  const finite = nums.filter((n) => Number.isFinite(n));
  if (!finite.length) return null;
  return Math.min(...finite);
}

function closestOnRoute(
  bridge: PplanLatLon,
  points: readonly PplanRouteMatchPoint[],
): { point: PplanLatLon; alongNm: number; distNm: number } | null {
  let along = 0;
  let best: { point: PplanLatLon; alongNm: number; distNm: number } | null = null;
  for (let i = 1; i < points.length; i++) {
    const start = points[i - 1]!;
    const end = points[i]!;
    const leg = pplanDistanceNm(start, end);
    const localEnd = toLocal(start, end);
    const localBridge = toLocal(start, bridge);
    const len2 = localEnd.x ** 2 + localEnd.y ** 2;
    const t =
      len2 <= 1e-9
        ? 0
        : Math.min(1, Math.max(0, (localBridge.x * localEnd.x + localBridge.y * localEnd.y) / len2));
    const point = {
      lat: start.lat + (end.lat - start.lat) * t,
      lon: start.lon + (end.lon - start.lon) * t,
    };
    const distNm = pplanDistanceNm(bridge, point);
    if (!best || distNm < best.distNm) {
      best = { point, alongNm: along + leg * t, distNm };
    }
    along += leg;
  }
  return best;
}

export function parsePplanRouteFeatureCatalog(raw: unknown): PplanRouteFeatureCatalog | null {
  if (!raw || typeof raw !== 'object') return null;
  const reporting = (raw as { reporting?: unknown }).reporting;
  const bridges = (raw as { bridges?: unknown }).bridges;
  if (!Array.isArray(reporting) || !Array.isArray(bridges)) return null;
  return {
    version: Number((raw as { version?: unknown }).version) || 1,
    reporting: reporting as PplanReportingFeature[],
    bridges: bridges as PplanBridgeFeature[],
  };
}

export function matchPplanRouteReporting(
  catalog: PplanRouteFeatureCatalog,
  points: readonly PplanRouteMatchPoint[],
): PplanRouteReportingHit[] {
  const hits: PplanRouteReportingHit[] = [];
  for (const feature of catalog.reporting) {
    const entry =
      feature.kind === 'polygon'
        ? polygonEntry(feature.ring, points)
        : lineEntry(feature, points);
    if (!entry) continue;
    hits.push({
      stationName: feature.stationName,
      vhfChannel: '',
      position: positionFor(entry.point, points),
      remarks: feature.remarks,
      alongNm: entry.alongNm,
    });
  }
  hits.sort((a, b) => a.alongNm - b.alongNm);
  return hits.slice(0, PPLAN_PASSAGE_CAPS.reporting);
}

export function matchPplanRouteBridges(
  catalog: PplanRouteFeatureCatalog,
  points: readonly PplanRouteMatchPoint[],
): PplanRouteBridgeHit[] {
  const hits: PplanRouteBridgeHit[] = [];
  for (const bridge of catalog.bridges) {
    if (!Number.isFinite(bridge.lat) || !Number.isFinite(bridge.lon)) continue;
    const close = closestOnRoute({ lat: bridge.lat, lon: bridge.lon }, points);
    const reach = Number.isFinite(bridge.reachNm) && bridge.reachNm > 0 ? bridge.reachNm : 1.2;
    if (!close || close.distNm > reach) continue;
    hits.push({
      name: bridge.name,
      position: positionFor(close.point, points) || bridge.position,
      verticalClearance: bridge.verticalClearance,
      horizontalClearance: bridge.horizontalClearance || '',
      alongNm: close.alongNm,
      clearanceM: clearanceMetres(bridge.verticalClearance),
    });
  }
  hits.sort((a, b) => a.alongNm - b.alongNm);
  if (hits.length <= PPLAN_PASSAGE_CAPS.bridges) return hits;
  const limiting = [...hits].sort((a, b) => {
    const ac = a.clearanceM ?? Number.POSITIVE_INFINITY;
    const bc = b.clearanceM ?? Number.POSITIVE_INFINITY;
    return ac - bc || a.alongNm - b.alongNm;
  });
  return limiting.slice(0, PPLAN_PASSAGE_CAPS.bridges).sort((a, b) => a.alongNm - b.alongNm);
}

export function pplanRouteMatchPoints(
  points: ReadonlyArray<{
    index: number;
    lat: number | null;
    lon: number | null;
  }>,
): PplanRouteMatchPoint[] {
  const out: PplanRouteMatchPoint[] = [];
  for (const point of points) {
    if (point.lat == null || point.lon == null) continue;
    if (!Number.isFinite(point.lat) || !Number.isFinite(point.lon)) continue;
    out.push({ index: point.index, lat: point.lat, lon: point.lon });
  }
  return out;
}
