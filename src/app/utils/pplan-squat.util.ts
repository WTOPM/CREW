import {
  SHIP_SPEED_ORDER_LABELS,
  type ShipSpeedOrderId,
  type ShipSpeedTable,
} from '../models/ship-speeds.models';
import {
  PPLAN_UKC_LEGS,
  type PplanUkcLeg,
  type PplanUkcVoyageBlock,
  type PplanVesselSettings,
} from '../models/pplan.models';
import { pplanShipLengthUsable } from './pplan-hull-length.util';

/** Open water, canal / prismatic channel, and confined water. */
export type PplanSquatWater = 'open' | 'canal' | 'confined';

export const PPLAN_SQUAT_WATERS: readonly PplanSquatWater[] = ['open', 'canal', 'confined'];

export const PPLAN_SQUAT_WATER_LABELS: Record<PplanSquatWater, string> = {
  open: 'Open water',
  canal: 'Canal',
  confined: 'Confined',
};

/** Barrass / company sheets: open 1, canal 1.43, confined 2. */
export const PPLAN_SQUAT_FACTOR: Record<PplanSquatWater, number> = {
  open: 1,
  canal: 1.43,
  confined: 2,
};

const TABLE_SPEED_IDS: readonly ShipSpeedOrderId[] = [
  'seaSpeed',
  'fullAhead',
  'halfAhead',
  'slowAhead',
  'deadSlowAhead',
];

export interface PplanSquatLegResult {
  leg: PplanUkcLeg;
  water: PplanSquatWater;
  speedKn: string;
  speedSource: string;
  density: string;
  volumeM3: string;
  cb: string;
  squatM: string;
  openM: string;
  canalM: string;
  confinedM: string;
  missing: string[];
}

export interface PplanSquatResult {
  lengthM: string;
  lengthSource: 'LBP' | 'LOA' | '';
  loaM: string;
  lbpM: string;
  breadthM: string;
  draftM: string;
  displacementT: string;
  legs: Record<PplanUkcLeg, PplanSquatLegResult>;
  maxSquatM: string;
  draftFwdInclM: string;
  draftAftInclM: string;
  missing: string[];
  warnings: string[];
}

export interface PplanSquatTrialResult {
  speedKn: string;
  density: string;
  densityLeg: PplanUkcLeg;
  lengthM: string;
  lengthSource: 'LBP' | 'LOA' | '';
  breadthM: string;
  draftM: string;
  displacementT: string;
  volumeM3: string;
  cb: string;
  openM: string;
  canalM: string;
  confinedM: string;
  draftFwdOpenM: string;
  draftAftOpenM: string;
  draftFwdCanalM: string;
  draftAftCanalM: string;
  draftFwdConfinedM: string;
  draftAftConfinedM: string;
  missing: string[];
  warnings: string[];
}

export interface PplanSquatTableRow {
  id: string;
  label: string;
  speedKn: string;
  openM: string;
  canalM: string;
  confinedM: string;
}

export interface PplanSquatTableResult {
  density: string;
  densityLeg: PplanUkcLeg | '';
  cb: string;
  rows: PplanSquatTableRow[];
  missing: string[];
  warnings: string[];
}

/**
 * Voyage Plan §1.3 prints restricted and unrestricted.
 * Departure and arrival use confined water. Sea uses open water.
 * Canal is calculated beside them and is the UKC sea-passage factor.
 */
const LEG_WATER: Record<PplanUkcLeg, PplanSquatWater> = {
  dep: 'confined',
  sea: 'open',
  arr: 'confined',
};

function num(raw: string | null | undefined): number | null {
  const n = Number(String(raw ?? '').trim().replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function fmt(value: number, digits: number): string {
  return (Math.round(value * 10 ** digits) / 10 ** digits).toFixed(digits);
}

/** Mean draught for CB. Mid if entered, otherwise the average of the ends that are present. */
export function pplanSquatDraftM(fwd: string, aft: string, mid: string): number | null {
  const midN = num(mid);
  if (midN != null) return midN;
  const f = num(fwd);
  const a = num(aft);
  if (f != null && a != null) return (f + a) / 2;
  return f ?? a;
}

/** CB = (Displacement / density) / (L × B × D). */
export function pplanBlockCoefficient(
  displacementT: number,
  density: number,
  lengthM: number,
  breadthM: number,
  draftM: number,
): number | null {
  const denom = lengthM * breadthM * draftM;
  if (!(denom > 0) || !(density > 0)) return null;
  return displacementT / density / denom;
}

/** A displacement hull cannot have CB above 1. */
export function pplanBlockCoefficientUsable(cb: number | null): cb is number {
  return cb != null && cb > 0 && cb <= 1;
}

/** Squat (m) = factor × CB × V² / 100. Open 1, canal 1.43, confined 2. */
export function pplanSquatM(cb: number, speedKn: number, water: PplanSquatWater): number {
  return (PPLAN_SQUAT_FACTOR[water] * cb * speedKn * speedKn) / 100;
}

function legSpeedKn(
  ukc: PplanUkcVoyageBlock,
  speeds: ShipSpeedTable,
  leg: PplanUkcLeg,
): string {
  const inputs = ukc.legs[leg];
  if (inputs.maxTransitSpeedKn.trim()) return inputs.maxTransitSpeedKn.trim();
  return speeds.find((row) => row.id === inputs.speedOrderId)?.speedKn?.trim() || '';
}

function legSpeedSource(ukc: PplanUkcVoyageBlock, leg: PplanUkcLeg): string {
  const inputs = ukc.legs[leg];
  if (inputs.maxTransitSpeedKn.trim()) return 'UKC max transit';
  const order = inputs.speedOrderId;
  return order ? SHIP_SPEED_ORDER_LABELS[order] : 'Ship speeds';
}

function volumeM3(displacement: number | null, density: number | null): string {
  if (displacement == null || density == null) return '';
  return fmt(displacement / density, 1);
}

function hullParts(input: {
  vessel: Pick<PplanVesselSettings, 'loaM' | 'lbpM' | 'breadthM'>;
  ukc: PplanUkcVoyageBlock;
  draftMidM: string;
}): {
  length: number | null;
  lengthSource: PplanSquatResult['lengthSource'];
  loa: number | null;
  lbp: number | null;
  breadth: number | null;
  draft: number | null;
  displacement: number | null;
  sharedMissing: string[];
  warnings: string[];
} {
  const lbp = num(input.vessel.lbpM);
  const loa = num(input.vessel.loaM);
  const breadth = num(input.vessel.breadthM);
  const draft = pplanSquatDraftM(input.ukc.draftFwdM, input.ukc.draftAftM, input.draftMidM);
  const displacement = num(input.ukc.displacementT);
  const warnings: string[] = [];
  const lbpOk = pplanShipLengthUsable(
    input.vessel.lbpM,
    input.vessel.loaM,
    input.vessel.breadthM,
    draft != null ? String(draft) : '',
  );
  const length = lbpOk ? lbp : null;
  const lengthSource: PplanSquatResult['lengthSource'] = lbpOk ? 'LBP' : '';
  if (lbp != null && !lbpOk) {
    warnings.push(`LBP ${fmt(lbp, 2)} m is not a ship length. CB uses LBP.`);
  }
  const sharedMissing: string[] = [];
  if (length == null) sharedMissing.push('LBP');
  if (breadth == null) sharedMissing.push('breadth');
  if (draft == null) sharedMissing.push('draught');
  if (displacement == null) sharedMissing.push('displacement');
  return { length, lengthSource, loa, lbp, breadth, draft, displacement, sharedMissing, warnings };
}

function legDensity(ukc: PplanUkcVoyageBlock, leg: PplanUkcLeg): string {
  if (leg === 'dep') return ukc.densityDep;
  if (leg === 'sea') return ukc.densitySea;
  return ukc.densityArr;
}

function squatTexts(cb: number, speed: number): Record<PplanSquatWater, string> {
  return {
    open: fmt(pplanSquatM(cb, speed, 'open'), 2),
    canal: fmt(pplanSquatM(cb, speed, 'canal'), 2),
    confined: fmt(pplanSquatM(cb, speed, 'confined'), 2),
  };
}

/**
 * Voyage Plan §1.3 squat and §1.4 draught including the maximum squat.
 * Departure and arrival use confined water. Sea uses open water.
 */
export function buildPplanSquat(input: {
  vessel: Pick<PplanVesselSettings, 'loaM' | 'lbpM' | 'breadthM'>;
  ukc: PplanUkcVoyageBlock;
  draftMidM: string;
  speeds: ShipSpeedTable;
}): PplanSquatResult {
  const hull = hullParts(input);
  const { length, lengthSource, breadth, draft, displacement, sharedMissing } = hull;
  const warnings = [...hull.warnings];

  const legs = {} as Record<PplanUkcLeg, PplanSquatLegResult>;
  let maxSquat: number | null = null;
  for (const leg of PPLAN_UKC_LEGS) {
    const water = LEG_WATER[leg];
    const speedRaw = legSpeedKn(input.ukc, input.speeds, leg);
    const densityRaw = legDensity(input.ukc, leg);
    const speed = num(speedRaw);
    const density = num(densityRaw);
    const missing = [...sharedMissing];
    if (speed == null) missing.push(`${leg} speed`);
    if (density == null) missing.push(`${leg} density`);
    let cb = '';
    let squatM = '';
    let openM = '';
    let canalM = '';
    let confinedM = '';
    if (
      length != null &&
      breadth != null &&
      draft != null &&
      displacement != null &&
      density != null
    ) {
      const cbN = pplanBlockCoefficient(displacement, density, length, breadth, draft);
      if (!pplanBlockCoefficientUsable(cbN)) {
        missing.push(`${leg} CB`);
        warnings.push(`${leg} CB is greater than 1. Check length, breadth, draught, displacement and density.`);
      } else {
        cb = fmt(cbN, 3);
        if (speed != null) {
          const texts = squatTexts(cbN, speed);
          openM = texts.open;
          canalM = texts.canal;
          confinedM = texts.confined;
          const squat = pplanSquatM(cbN, speed, water);
          squatM = fmt(squat, 2);
          maxSquat = maxSquat == null ? squat : Math.max(maxSquat, squat);
        }
      }
    }
    legs[leg] = {
      leg,
      water,
      speedKn: speedRaw.trim(),
      speedSource: legSpeedSource(input.ukc, leg),
      density: densityRaw.trim(),
      volumeM3: volumeM3(displacement, density),
      cb,
      squatM,
      openM,
      canalM,
      confinedM,
      missing,
    };
  }

  const fwd = num(input.ukc.draftFwdM);
  const aft = num(input.ukc.draftAftM);
  const missing = [...new Set(PPLAN_UKC_LEGS.flatMap((leg) => legs[leg].missing))];
  return {
    lengthM: length != null ? fmt(length, 2) : '',
    lengthSource,
    loaM: hull.loa != null ? fmt(hull.loa, 2) : '',
    lbpM: hull.lbp != null ? fmt(hull.lbp, 2) : '',
    breadthM: breadth != null ? fmt(breadth, 2) : '',
    draftM: draft != null ? fmt(draft, 2) : '',
    displacementT: input.ukc.displacementT.trim(),
    legs,
    maxSquatM: maxSquat != null ? fmt(maxSquat, 2) : '',
    draftFwdInclM: fwd != null && maxSquat != null && !missing.length ? fmt(fwd + maxSquat, 2) : '',
    draftAftInclM: aft != null && maxSquat != null && !missing.length ? fmt(aft + maxSquat, 2) : '',
    missing,
    warnings: [...new Set(warnings)],
  };
}

/** Extra squat check for one entered speed. Does not change the voyage §1.4 figure. */
export function buildPplanSquatTrial(input: {
  vessel: Pick<PplanVesselSettings, 'loaM' | 'lbpM' | 'breadthM'>;
  ukc: PplanUkcVoyageBlock;
  draftMidM: string;
  speedKn: string;
  densityLeg: PplanUkcLeg;
}): PplanSquatTrialResult {
  const hull = hullParts(input);
  const speed = num(input.speedKn);
  const densityRaw = legDensity(input.ukc, input.densityLeg);
  const density = num(densityRaw);
  const missing = [...hull.sharedMissing];
  const warnings = [...hull.warnings];
  if (speed == null) missing.push('speed');
  if (density == null) missing.push(`${input.densityLeg} density`);

  let cb = '';
  let openM = '';
  let canalM = '';
  let confinedM = '';
  let open: number | null = null;
  let canal: number | null = null;
  let confined: number | null = null;
  if (
    hull.length != null &&
    hull.breadth != null &&
    hull.draft != null &&
    hull.displacement != null &&
    density != null
  ) {
    const cbN = pplanBlockCoefficient(
      hull.displacement,
      density,
      hull.length,
      hull.breadth,
      hull.draft,
    );
    if (!pplanBlockCoefficientUsable(cbN)) {
      missing.push('CB');
      warnings.push('CB is greater than 1. Check length, breadth, draught, displacement and density.');
    } else {
      cb = fmt(cbN, 3);
      if (speed != null) {
        open = pplanSquatM(cbN, speed, 'open');
        canal = pplanSquatM(cbN, speed, 'canal');
        confined = pplanSquatM(cbN, speed, 'confined');
        openM = fmt(open, 2);
        canalM = fmt(canal, 2);
        confinedM = fmt(confined, 2);
      }
    }
  }

  const fwd = num(input.ukc.draftFwdM);
  const aft = num(input.ukc.draftAftM);
  const plus = (draftEnd: number | null, squat: number | null): string =>
    draftEnd != null && squat != null ? fmt(draftEnd + squat, 2) : '';

  return {
    speedKn: input.speedKn.trim(),
    density: densityRaw.trim(),
    densityLeg: input.densityLeg,
    lengthM: hull.length != null ? fmt(hull.length, 2) : '',
    lengthSource: hull.lengthSource,
    breadthM: hull.breadth != null ? fmt(hull.breadth, 2) : '',
    draftM: hull.draft != null ? fmt(hull.draft, 2) : '',
    displacementT: input.ukc.displacementT.trim(),
    volumeM3: volumeM3(hull.displacement, density),
    cb,
    openM,
    canalM,
    confinedM,
    draftFwdOpenM: plus(fwd, open),
    draftAftOpenM: plus(aft, open),
    draftFwdCanalM: plus(fwd, canal),
    draftAftCanalM: plus(aft, canal),
    draftFwdConfinedM: plus(fwd, confined),
    draftAftConfinedM: plus(aft, confined),
    missing,
    warnings: [...new Set(warnings)],
  };
}

function tableDensityLeg(ukc: PplanUkcVoyageBlock): PplanUkcLeg | '' {
  if (num(ukc.densitySea) != null) return 'sea';
  if (num(ukc.densityDep) != null) return 'dep';
  if (num(ukc.densityArr) != null) return 'arr';
  return '';
}

/** Squat at each ahead speed in open water, canal and confined water. Does not change §1.4. */
export function buildPplanSquatTable(input: {
  vessel: Pick<PplanVesselSettings, 'loaM' | 'lbpM' | 'breadthM'>;
  ukc: PplanUkcVoyageBlock;
  draftMidM: string;
  speeds: ShipSpeedTable;
}): PplanSquatTableResult {
  const hull = hullParts(input);
  const densityLeg = tableDensityLeg(input.ukc);
  const densityRaw = densityLeg ? legDensity(input.ukc, densityLeg) : '';
  const density = num(densityRaw);
  const missing = [...hull.sharedMissing];
  const warnings = [...hull.warnings];
  if (density == null) missing.push('density');

  let cb = '';
  let cbN: number | null = null;
  if (
    hull.length != null &&
    hull.breadth != null &&
    hull.draft != null &&
    hull.displacement != null &&
    density != null
  ) {
    const calculated = pplanBlockCoefficient(
      hull.displacement,
      density,
      hull.length,
      hull.breadth,
      hull.draft,
    );
    if (!pplanBlockCoefficientUsable(calculated)) {
      missing.push('CB');
      warnings.push('CB is greater than 1. Check length, breadth, draught, displacement and density.');
    } else {
      cbN = calculated;
      cb = fmt(calculated, 3);
    }
  }

  const rows: PplanSquatTableRow[] = [];
  for (const id of TABLE_SPEED_IDS) {
    const row = input.speeds.find((item) => item.id === id);
    const speedRaw = row?.speedKn?.trim() ?? '';
    const speed = num(speedRaw);
    if (!speedRaw) continue;
    const texts = cbN != null && speed != null ? squatTexts(cbN, speed) : null;
    rows.push({
      id,
      label: row?.label?.trim() || SHIP_SPEED_ORDER_LABELS[id],
      speedKn: speedRaw,
      openM: texts?.open ?? '',
      canalM: texts?.canal ?? '',
      confinedM: texts?.confined ?? '',
    });
  }
  if (!rows.length) missing.push('ship speeds');

  return {
    density: densityRaw.trim(),
    densityLeg,
    cb,
    rows,
    missing: [...new Set(missing)],
    warnings: [...new Set(warnings)],
  };
}
