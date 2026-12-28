import type { AppData } from '../models/crew.models';
import {
  PPLAN_UKC_LEGS,
  type PplanUkcLeg,
  type PplanUkcLegInputs,
} from '../models/pplan.models';
import { parsePplanChartDepthM, pplanCatzocAllowanceM } from './pplan-catzoc.util';
import { pplanStaticDraftFromFa } from './pplan-ukc-format.util';

export interface PplanUkcLegClearance {
  leg: PplanUkcLeg;
  ukcM: string;
  missing: string[];
}

function num(raw: string | null | undefined): number | null {
  const text = String(raw ?? '').trim().replace(',', '.');
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

function positive(raw: string | null | undefined): number | null {
  const n = num(raw);
  return n != null && n > 0 ? n : null;
}

function fmt2(value: number): string {
  return (Math.round(value * 100) / 100).toFixed(2);
}

function speedKn(data: AppData, leg: PplanUkcLegInputs): number | null {
  const typed = positive(leg.maxTransitSpeedKn);
  if (typed != null) return typed;
  const row = data.shipSpeeds.find((item) => item.id === leg.speedOrderId);
  return positive(row?.speedKn);
}

function densityOf(data: AppData, leg: PplanUkcLeg): number | null {
  const ukc = data.pplanLibrary.draft.ukc;
  if (leg === 'dep') return positive(ukc.densityDep);
  if (leg === 'sea') return positive(ukc.densitySea);
  return positive(ukc.densityArr);
}

/**
 * 2M-0103 Under Keel Clearance for one leg.
 * Same inputs and factors as the Excel sheet: squat 2 / 1.43 / 2, LOA × breadth,
 * density allowance from FW allowance, then controlled depth minus dynamic draft.
 */
export function buildPplanUkcLegClearance(data: AppData, leg: PplanUkcLeg): PplanUkcLegClearance {
  const vessel = data.pplanLibrary.vessel;
  const ukc = data.pplanLibrary.draft.ukc;
  const inputs = ukc.legs[leg];
  const missing: string[] = [];

  const loa = positive(vessel.loaM);
  const breadth = positive(vessel.breadthM);
  const fwMm = num(vessel.fwAllowanceMm);
  const draft = positive(pplanStaticDraftFromFa(ukc.draftFwdM, ukc.draftAftM));
  const displacement = positive(ukc.displacementT);
  const density = densityOf(data, leg);
  const speed = speedKn(data, inputs);
  const chartDepth = parsePplanChartDepthM(inputs.chartDepthM);
  const list = num(inputs.listAllowanceM) ?? 0;
  const tide = num(inputs.tideHeightM) ?? 0;
  const sea = num(inputs.seaStateAllowanceM) ?? 0;
  const master = num(inputs.masterCorrectionM) ?? 0;

  if (loa == null) missing.push('LOA');
  if (breadth == null) missing.push('breadth');
  if (fwMm == null) missing.push('FW allowance');
  if (draft == null) missing.push('static draft');
  if (displacement == null) missing.push('displacement');
  if (density == null) missing.push('density');
  if (speed == null) missing.push('speed');
  if (chartDepth == null) missing.push('chart depth');

  let catzoc = num(inputs.catzocAllowanceM);
  if (catzoc == null && chartDepth != null) {
    catzoc = pplanCatzocAllowanceM(inputs.catzoc, chartDepth);
  }
  if (catzoc == null) missing.push('CATZOC');

  if (missing.length || loa == null || breadth == null || fwMm == null || draft == null) {
    return { leg, ukcM: '', missing };
  }
  if (displacement == null || density == null || speed == null || chartDepth == null || catzoc == null) {
    return { leg, ukcM: '', missing };
  }

  const cb = displacement / density / (loa * breadth * draft);
  const squatFactor = leg === 'sea' ? 1.43 : 2;
  const squat = (squatFactor * cb * speed * speed) / 100;
  const densityAllow = (1.025 - density) * (fwMm / 1000 / 0.025);
  const dynamicDraft = draft + list + squat + densityAllow;
  const controlled = chartDepth + catzoc + tide + sea + master;
  return { leg, ukcM: fmt2(controlled - dynamicDraft), missing: [] };
}

export function buildPplanUkcClearances(
  data: AppData,
): Record<PplanUkcLeg, PplanUkcLegClearance> {
  return {
    dep: buildPplanUkcLegClearance(data, 'dep'),
    sea: buildPplanUkcLegClearance(data, 'sea'),
    arr: buildPplanUkcLegClearance(data, 'arr'),
  };
}

export function pplanUkcClearanceSummary(data: AppData): string {
  return PPLAN_UKC_LEGS.map((leg) => {
    const row = buildPplanUkcLegClearance(data, leg);
    return row.ukcM ? `${leg} ${row.ukcM}` : '';
  })
    .filter(Boolean)
    .join(' · ');
}
