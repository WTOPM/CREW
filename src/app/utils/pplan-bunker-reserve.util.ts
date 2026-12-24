import type { EtaPlan } from '../models/eta.models';
import type { PplanBunkerReserve, PplanUkcVoyageBlock } from '../models/pplan.models';
import type { ShipFoCurveRow, ShipSpeedTable } from '../models/ship-speeds.models';
import { calculateEta, wallClockToUtcMs } from './eta-calculator.util';
import {
  collectAheadSpeedRpmPoints,
  collectShipFoRpmPoints,
  formatBunkerMt,
  formatShipFoMtH,
  interpolateRpmFromSpeedKn,
  interpolateShipFoMtH,
  parseShipDecimal,
} from './ship-fo-curve.util';

export interface PplanBunkerCalc {
  hours: number;
  rpm: number | null;
  foMtH: number;
  reserveDays: number;
  requiredMt: number;
  reserveMt: number;
  totalMt: number;
  requiredLabel: string;
  reserveLabel: string;
  totalLabel: string;
  foLabel: string;
  note: string;
}

function reserveDaysFor(kind: PplanBunkerReserve['passageKind']): number {
  return kind === 'coastal' ? 2 : 3;
}

function fallbackRpm(speeds: ShipSpeedTable, ukc: PplanUkcVoyageBlock): number | null {
  const seaId = ukc.legs.sea.speedOrderId || 'fullAhead';
  const sea = speeds.find((r) => r.id === seaId);
  const seaRpm = parseShipDecimal(sea?.rpm);
  if (seaRpm != null) return seaRpm;
  for (const id of ['fullAhead', 'seaSpeed', 'halfAhead'] as const) {
    const rpm = parseShipDecimal(speeds.find((r) => r.id === id)?.rpm);
    if (rpm != null) return rpm;
  }
  return null;
}

function rpmForSpeed(
  speeds: ShipSpeedTable,
  ukc: PplanUkcVoyageBlock,
  speedKn: number | null,
  overrideRpm: number | null,
): number | null {
  if (overrideRpm != null) return overrideRpm;
  if (speedKn != null && speedKn > 0) {
    const hit = interpolateRpmFromSpeedKn(collectAheadSpeedRpmPoints(speeds), speedKn);
    if (hit) return hit.value;
  }
  return fallbackRpm(speeds, ukc);
}

function foAtRpm(
  speeds: ShipSpeedTable,
  curve: ShipFoCurveRow[],
  rpm: number | null,
): number | null {
  const points = collectShipFoRpmPoints(speeds, curve);
  if (!points.length) return null;
  if (rpm == null) {
    if (points.length === 1) return points[0]!.foMtH;
    return null;
  }
  return interpolateShipFoMtH(points, rpm)?.value ?? null;
}

/** Passage hours: ETA legs first, else departure→arrival wall clock. */
export function pplanPassageHours(eta: EtaPlan): number {
  const calc = calculateEta(eta);
  if (calc.totalHours > 0) return calc.totalHours;
  const dep = wallClockToUtcMs(eta.departureDate, eta.departureTime, eta.departureUtcOffsetHours);
  const arr = wallClockToUtcMs(eta.arrivalDate, eta.arrivalTime, eta.arrivalUtcOffsetHours);
  if (dep == null || arr == null || arr <= dep) return 0;
  return (arr - dep) / 3_600_000;
}

export function calcPplanBunkerReserve(input: {
  eta: EtaPlan;
  speeds: ShipSpeedTable;
  curve: ShipFoCurveRow[];
  ukc: PplanUkcVoyageBlock;
  bunker: PplanBunkerReserve;
}): PplanBunkerCalc | null {
  const hoursTotal = pplanPassageHours(input.eta);
  if (!(hoursTotal > 0)) return null;

  const overrideRpm = parseShipDecimal(input.bunker.steamingRpm);
  const legs = input.eta.legs ?? [];
  let fuel = 0;
  let hours = 0;
  let rpmUsed: number | null = overrideRpm;
  let foUsed: number | null = null;
  let legCount = 0;

  const usableLegs = legs.filter((leg) => leg.distanceNm > 0 && leg.speedKnots > 0);
  if (usableLegs.length && overrideRpm == null) {
    for (const leg of usableLegs) {
      const legHours = leg.distanceNm / leg.speedKnots;
      const rpm = rpmForSpeed(input.speeds, input.ukc, leg.speedKnots, null);
      const fo = foAtRpm(input.speeds, input.curve, rpm);
      if (fo == null) return null;
      fuel += legHours * fo;
      hours += legHours;
      rpmUsed = rpm;
      foUsed = fo;
      legCount += 1;
    }
  } else {
    const rpm = rpmForSpeed(input.speeds, input.ukc, null, overrideRpm);
    const fo = foAtRpm(input.speeds, input.curve, rpm);
    if (fo == null) return null;
    hours = hoursTotal;
    fuel = hours * fo;
    rpmUsed = rpm;
    foUsed = fo;
  }

  if (!(hours > 0) || foUsed == null) return null;
  const foAvg = fuel / hours;
  const days = reserveDaysFor(input.bunker.passageKind);
  const requiredMt = fuel;
  const reserveMt = days * 24 * foAvg;
  const totalMt = requiredMt + reserveMt;
  const rpmNote =
    overrideRpm != null && rpmUsed != null
      ? ` @ ${formatShipFoMtH(rpmUsed)} RPM`
      : legCount > 0
        ? ` · ${legCount} ETA leg speeds`
        : '';
  return {
    hours,
    rpm: overrideRpm != null ? rpmUsed : null,
    foMtH: foAvg,
    reserveDays: days,
    requiredMt,
    reserveMt,
    totalMt,
    requiredLabel: formatBunkerMt(requiredMt),
    reserveLabel: formatBunkerMt(reserveMt),
    totalLabel: formatBunkerMt(totalMt),
    foLabel: formatShipFoMtH(foAvg),
    note: `${formatShipFoMtH(hours)} h · FO ${formatShipFoMtH(foAvg)} mt/h${rpmNote} · reserve ${days} d`,
  };
}

/**
 * Write Condition Summary heavy fuel into Quantity on board before departure,
 * in the FO column that is selected now.
 *
 * fill-empty: only an empty selected cell.
 * overwrite-active: a new Condition Summary replaces the selected cell.
 * move-to-active: the FO column changed; the summary figure follows the selection.
 * A figure the officer typed, different from the summary, stays in its column.
 */
export function pplanBunkerRobFromHeavyFuel(
  bunker: PplanBunkerReserve,
  heavyFuelT: string,
  mode: 'fill-empty' | 'overwrite-active' | 'move-to-active',
  previousFuel?: PplanBunkerReserve['activeFuel'],
): PplanBunkerReserve {
  const heavy = String(heavyFuelT ?? '').trim();
  if (!heavy) return bunker;
  const ls = bunker.activeFuel === 'ls';
  const activeKey = ls ? 'robLs' : 'robHs';
  const otherKey = ls ? 'robHs' : 'robLs';
  const active = bunker[activeKey].trim();
  const other = bunker[otherKey].trim();

  let nextActive = active;
  let nextOther = other;
  if (mode === 'overwrite-active') {
    nextActive = heavy;
    if (other === heavy) nextOther = '';
  } else if (mode === 'move-to-active') {
    const previousKey = previousFuel === 'ls' ? 'robLs' : previousFuel === 'hs' ? 'robHs' : otherKey;
    const previous = bunker[previousKey].trim();
    if (previous === heavy && previousKey !== activeKey) nextOther = '';
    if (!active) nextActive = heavy;
  } else if (!active) {
    nextActive = heavy;
    if (other === heavy) nextOther = '';
  }

  if (nextActive === active && nextOther === other) return bunker;
  return {
    ...bunker,
    [activeKey]: nextActive,
    [otherKey]: nextOther,
  };
}

export function bunkerColumnTotal(required: string, reserve: string): string {
  const a = parseShipDecimal(required);
  const b = parseShipDecimal(reserve);
  if (a == null || b == null) return '';
  return formatBunkerMt(a + b);
}

/** Stored edits win; empty active column is filled from the live calc. */
export function resolvePplanBunkerWordValues(input: {
  eta: EtaPlan;
  speeds: ShipSpeedTable;
  curve: ShipFoCurveRow[];
  ukc: PplanUkcVoyageBlock;
  bunker: PplanBunkerReserve;
}): {
  requiredHs: string;
  requiredLs: string;
  reserveHs: string;
  reserveLs: string;
  totalHs: string;
  totalLs: string;
  robHs: string;
  robLs: string;
} {
  const b = input.bunker;
  const calc = calcPplanBunkerReserve(input);
  const active = b.activeFuel === 'ls' ? 'ls' : 'hs';
  const requiredHs =
    b.requiredHs.trim() || (active === 'hs' && calc ? calc.requiredLabel : '');
  const requiredLs =
    b.requiredLs.trim() || (active === 'ls' && calc ? calc.requiredLabel : '');
  const reserveHs = b.reserveHs.trim() || (active === 'hs' && calc ? calc.reserveLabel : '');
  const reserveLs = b.reserveLs.trim() || (active === 'ls' && calc ? calc.reserveLabel : '');
  return {
    requiredHs,
    requiredLs,
    reserveHs,
    reserveLs,
    totalHs: bunkerColumnTotal(requiredHs, reserveHs),
    totalLs: bunkerColumnTotal(requiredLs, reserveLs),
    robHs: b.robHs.trim(),
    robLs: b.robLs.trim(),
  };
}
