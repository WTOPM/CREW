/**
 * Natural roll period for Voyage Plan §1.5.
 *
 * 2008 IS Code (MSC.267(85) §2.3.4), used when a roll period was not measured:
 *   T = 2 · C · B / √GM
 *   C = 0.373 + 0.023 · (B / d) − 0.043 · (L / 100)
 *
 * GM is the free-surface-corrected metacentric height. The Code defines L as
 * the waterline length. P.PLAN uses LBP for this length.
 * Mean draught is Draft Mid, or the mean of FWD and AFT when Mid is empty.
 *
 * The same period is T = 2πk / √(g · GM) when the roll radius of gyration is
 * k = C · B · √g / π. That radius is not in the loading papers, so the Code
 * coefficient is the practical form of the same estimate.
 */

import { pplanShipLengthUsable } from './pplan-hull-length.util';

export interface PplanRollPeriodInput {
  gmM: string;
  breadthM: string;
  lbpM: string;
  loaM?: string;
  draftMidM: string;
  draftFwdM: string;
  draftAftM: string;
}

export interface PplanRollPeriodEstimate {
  periodS: number | null;
  coefficientC: number | null;
  meanDraftM: number | null;
  missing: string[];
  outsideCodeRange: boolean;
}

function parsePositive(raw: string): number | null {
  const n = Number(String(raw ?? '').trim().replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

export function pplanMeanDraftM(draftMidM: string, draftFwdM: string, draftAftM: string): number | null {
  const mid = parsePositive(draftMidM);
  if (mid != null) return mid;
  const fwd = parsePositive(draftFwdM);
  const aft = parsePositive(draftAftM);
  if (fwd == null || aft == null) return null;
  return (fwd + aft) / 2;
}

/** IS Code roll coefficient. Null when breadth, draught or length is missing. */
export function pplanRollCoefficientC(breadthM: number, draftM: number, lengthM: number): number | null {
  if (!(breadthM > 0) || !(draftM > 0) || !(lengthM > 0)) return null;
  return 0.373 + 0.023 * (breadthM / draftM) - 0.043 * (lengthM / 100);
}

export function formatPplanRollPeriodS(periodS: number): string {
  return (Math.round(periodS * 10) / 10).toFixed(1);
}

export function estimatePplanRollPeriod(input: PplanRollPeriodInput): PplanRollPeriodEstimate {
  const missing: string[] = [];
  const gm = parsePositive(input.gmM);
  const breadth = parsePositive(input.breadthM);
  const draft = pplanMeanDraftM(input.draftMidM, input.draftFwdM, input.draftAftM);
  const length = pplanShipLengthUsable(
    input.lbpM,
    input.loaM ?? '',
    input.breadthM,
    draft != null ? String(draft) : '',
  )
    ? parsePositive(input.lbpM)
    : null;
  if (gm == null) missing.push("GM'");
  if (breadth == null) missing.push('breadth');
  if (length == null) missing.push('LBP');
  if (draft == null) missing.push('mean draught');
  if (missing.length) {
    return { periodS: null, coefficientC: null, meanDraftM: draft, missing, outsideCodeRange: false };
  }

  const coefficientC = pplanRollCoefficientC(breadth!, draft!, length!);
  if (coefficientC == null || coefficientC <= 0) {
    return {
      periodS: null,
      coefficientC,
      meanDraftM: draft,
      missing: ['roll coefficient'],
      outsideCodeRange: false,
    };
  }

  const periodS = (2 * coefficientC * breadth!) / Math.sqrt(gm!);
  const outsideCodeRange = breadth! / draft! >= 3.5 || periodS >= 20;
  return { periodS, coefficientC, meanDraftM: draft, missing: [], outsideCodeRange };
}

/** Measured period wins. Otherwise the IS Code estimate, or empty. */
export function pplanVoyageRollPeriodS(measuredS: string, estimate: PplanRollPeriodEstimate): string {
  const measured = String(measuredS ?? '').trim();
  if (measured) return measured;
  if (estimate.periodS == null) return '';
  return formatPplanRollPeriodS(estimate.periodS);
}

export function pplanEstimatedRollPeriodText(input: PplanRollPeriodInput): string {
  const estimate = estimatePplanRollPeriod(input);
  return estimate.periodS == null ? '' : formatPplanRollPeriodS(estimate.periodS);
}
