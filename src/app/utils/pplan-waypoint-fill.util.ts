import type { AppData } from '../models/crew.models';
import type { PplanPilotPort } from '../models/pplan-pilot-library.models';
import type { PplanUkcLeg, PplanVesselSettings } from '../models/pplan.models';
import { buildPplanUkcClearances } from './pplan-ukc-calc.util';
import { pplanDistanceNm } from './pplan-route-features.util';

/** Beyond this distance from a catalog port the leg is treated as open sea. */
export const PPLAN_OPEN_SEA_PORT_NM = 24;

export type PplanWaypointPhase = 'pilotage' | 'coastal' | 'openSea';

export interface PplanWaypointFillPoint {
  index: number;
  name?: string;
  lat: number | null;
  lon: number | null;
  course: number | null;
  distanceNm: number;
  ukc?: string;
  fixingMethod?: string;
  fixIntervalMin?: string;
}

export interface PplanWaypointAutoFill {
  ukc: string;
  fixingMethod: string;
  fixIntervalMin: string;
  phase: PplanWaypointPhase;
  leg: PplanUkcLeg;
}

function text(value: string | null | undefined): string {
  return String(value ?? '').trim();
}

function finiteCoord(point: { lat: number | null; lon: number | null }): point is {
  lat: number;
  lon: number;
} {
  return (
    point.lat != null &&
    point.lon != null &&
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lon)
  );
}

function isPilotOff(name: string): boolean {
  return /pilot\s*off|p\s*\/\s*off/i.test(name);
}

function isArrivalPilot(name: string): boolean {
  return /\bpstn\b|pilot\s*station|pilot\s*boarding|p\s*\/\s*stn|plt\s*stn/i.test(name);
}

/** Initial bearing from one waypoint to the next, degrees true. */
export function pplanWaypointBearingDeg(
  from: { lat: number; lon: number },
  to: { lat: number; lon: number },
): number {
  const φ1 = (from.lat * Math.PI) / 180;
  const φ2 = (to.lat * Math.PI) / 180;
  const Δλ = ((to.lon - from.lon) * Math.PI) / 180;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return (deg + 360) % 360;
}

function formatBearing(deg: number): string {
  const rounded = Math.round(deg * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function formatDist(nm: number): string {
  const rounded = Math.round(nm * 1000) / 1000;
  return String(rounded);
}

function nearestPortNm(
  point: { lat: number; lon: number },
  ports: readonly PplanPilotPort[],
): number | null {
  let best = Infinity;
  for (const port of ports) {
    if (port.lat == null || port.lon == null) continue;
    const nm = pplanDistanceNm(point, { lat: port.lat, lon: port.lon });
    if (nm < best) best = nm;
  }
  return Number.isFinite(best) ? best : null;
}

function phaseBounds(points: readonly PplanWaypointFillPoint[]): {
  depEnd: number;
  arrStart: number;
} {
  let depEnd = -1;
  for (let i = 0; i < points.length; i++) {
    if (isPilotOff(text(points[i]?.name))) {
      depEnd = i;
      break;
    }
  }
  let arrStart = points.length;
  for (let i = points.length - 1; i > depEnd; i--) {
    if (isArrivalPilot(text(points[i]?.name))) {
      arrStart = i;
      break;
    }
  }
  return { depEnd, arrStart };
}

function phaseOf(
  index: number,
  point: PplanWaypointFillPoint,
  bounds: { depEnd: number; arrStart: number },
  ports: readonly PplanPilotPort[],
): PplanWaypointPhase {
  if (bounds.depEnd >= 0 && index <= bounds.depEnd) return 'pilotage';
  if (index >= bounds.arrStart) return 'pilotage';
  if (!finiteCoord(point) || !ports.length) return 'coastal';
  const nm = nearestPortNm(point, ports);
  if (nm != null && nm > PPLAN_OPEN_SEA_PORT_NM) return 'openSea';
  return 'coastal';
}

function legOf(phaseIndex: number, bounds: { depEnd: number; arrStart: number }): PplanUkcLeg {
  if (bounds.depEnd >= 0 && phaseIndex <= bounds.depEnd) return 'dep';
  if (phaseIndex >= bounds.arrStart) return 'arr';
  return 'sea';
}

function intervalOf(phase: PplanWaypointPhase, vessel: PplanVesselSettings): string {
  if (phase === 'pilotage') return text(vessel.positionFixingPilotageMin);
  if (phase === 'openSea') return text(vessel.positionFixingOpenSeaMin);
  return text(vessel.positionFixingCoastalMin);
}

function methodOf(
  phase: PplanWaypointPhase,
  prev: PplanWaypointFillPoint | null,
  point: PplanWaypointFillPoint,
): string {
  const means = phase === 'pilotage' ? 'GNSS / Visual' : 'GNSS / Radar';
  if (!prev || !finiteCoord(prev) || !finiteCoord(point)) return means;
  const dist =
    Number.isFinite(point.distanceNm) && point.distanceNm > 0
      ? point.distanceNm
      : pplanDistanceNm(prev, point);
  if (!(dist > 0)) return means;
  const bearing =
    point.course != null && Number.isFinite(point.course)
      ? point.course
      : pplanWaypointBearingDeg(prev, point);
  return `${formatBearing(bearing)}° / ${formatDist(dist)} NM · ${means}`;
}

/** Auto UKC, fixing method and interval for each waypoint. User text is kept by the caller. */
export function buildPplanWaypointAutoFills(
  points: readonly PplanWaypointFillPoint[],
  data: AppData,
  ports: readonly PplanPilotPort[] = [],
): PplanWaypointAutoFill[] {
  const bounds = phaseBounds(points);
  const clearances = buildPplanUkcClearances(data);
  const vessel = data.pplanLibrary.vessel;
  return points.map((point, index) => {
    const phase = phaseOf(index, point, bounds, ports);
    const leg = legOf(index, bounds);
    return {
      phase,
      leg,
      ukc: clearances[leg].ukcM,
      fixingMethod: methodOf(phase, index > 0 ? points[index - 1]! : null, point),
      fixIntervalMin: intervalOf(phase, vessel),
    };
  });
}

/** Keep a typed waypoint value; otherwise use the program fill. */
export function applyPplanWaypointAutoFill<T extends PplanWaypointFillPoint>(
  points: readonly T[],
  data: AppData,
  ports: readonly PplanPilotPort[] = [],
): T[] {
  const fills = buildPplanWaypointAutoFills(points, data, ports);
  return points.map((point, index) => {
    const fill = fills[index]!;
    return {
      ...point,
      ukc: text(point.ukc) || fill.ukc,
      fixingMethod: text(point.fixingMethod) || fill.fixingMethod,
      fixIntervalMin: text(point.fixIntervalMin) || fill.fixIntervalMin,
    };
  });
}
