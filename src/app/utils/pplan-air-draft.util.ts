import type { AppData } from '../models/crew.models';
import { pplanShipLengthUsable } from './pplan-hull-length.util';

export interface PplanAirDraftInput {
  heightKeelToMastTop: string;
  draftFwdM: string;
  draftAftM: string;
  shipDraftFore: string;
  shipDraftAft: string;
  lbpM: string;
  loaM?: string;
  breadthM?: string;
  aftDraftToHighestM: string;
  fwAllowanceMm: string;
  densities: readonly string[];
}

function parseMetres(raw: string | undefined | null): number | null {
  const text = String(raw ?? '')
    .trim()
    .replace(/\s/g, '')
    .replace(',', '.');
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

function formatAirDraftM(value: number): string {
  return (Math.round(value * 10) / 10).toFixed(1);
}

function voyageDrafts(input: PplanAirDraftInput): { fwd: number | null; aft: number | null } {
  const fwd = parseMetres(input.draftFwdM);
  const aft = parseMetres(input.draftAftM);
  if (fwd != null || aft != null) return { fwd, aft };
  return {
    fwd: parseMetres(input.shipDraftFore),
    aft: parseMetres(input.shipDraftAft),
  };
}

/** Density allowance from 2M-0103 row 34. Empty density or FWA leaves the allowance at 0. */
function densityAllowanceM(densityRaw: string, fwAllowanceMm: string): number {
  const density = parseMetres(densityRaw);
  const fwa = parseMetres(fwAllowanceMm);
  if (density == null || fwa == null) return 0;
  return (1.025 - density) * (fwa / 1000 / 0.025);
}

/**
 * Air draft for one draught set.
 * With LBP and aft-draft-to-highest this is the 2M-0103 Air Draft formula.
 * Otherwise: keel–mast minus the deeper of FWD / AFT.
 */
function airDraftForLeg(
  keel: number,
  fwd: number | null,
  aft: number | null,
  input: PplanAirDraftInput,
  densityRaw: string,
): number | null {
  const draftForLength = fwd != null && aft != null ? String((fwd + aft) / 2) : '';
  const lbp = pplanShipLengthUsable(
    input.lbpM,
    input.loaM ?? '',
    input.breadthM ?? '',
    draftForLength,
  )
    ? parseMetres(input.lbpM)
    : null;
  const aftToHighest = parseMetres(input.aftDraftToHighestM);
  if (fwd != null && aft != null && lbp != null && lbp > 0 && aftToHighest != null) {
    const trim = ((fwd - aft) * aftToHighest) / lbp;
    return keel - trim - aft - densityAllowanceM(densityRaw, input.fwAllowanceMm);
  }
  const draft = fwd == null ? aft : aft == null ? fwd : Math.max(fwd, aft);
  if (draft == null) return null;
  return keel - draft;
}

/**
 * Required bridge clearance for this ship: the greatest air draft on the voyage.
 * No company margin is added.
 */
export function pplanShipAirDraftM(input: PplanAirDraftInput): string {
  const keel = parseMetres(input.heightKeelToMastTop);
  if (keel == null) return '';
  const { fwd, aft } = voyageDrafts(input);
  const densities = input.densities.map((d) => String(d ?? '').trim()).filter(Boolean);
  const legs = densities.length ? densities : [''];
  const values: number[] = [];
  for (const density of legs) {
    const value = airDraftForLeg(keel, fwd, aft, input, density);
    if (value != null && Number.isFinite(value)) values.push(value);
  }
  if (!values.length) return '';
  return formatAirDraftM(Math.max(...values));
}

export function pplanShipAirDraftFromData(data: AppData): string {
  const ukc = data.pplanLibrary.draft.ukc;
  const vessel = data.pplanLibrary.vessel;
  return pplanShipAirDraftM({
    heightKeelToMastTop: data.ship.heightKeelToMastTop,
    draftFwdM: ukc.draftFwdM,
    draftAftM: ukc.draftAftM,
    shipDraftFore: data.ship.draftFore,
    shipDraftAft: data.ship.draftAft,
    lbpM: vessel.lbpM,
    loaM: vessel.loaM,
    breadthM: vessel.breadthM,
    aftDraftToHighestM: vessel.aftDraftToHighestM,
    fwAllowanceMm: vessel.fwAllowanceMm,
    densities: [ukc.densityDep, ukc.densitySea, ukc.densityArr],
  });
}
