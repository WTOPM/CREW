/**
 * CATZOC (Category Zone of Confidence) depth accuracy for UKC row 40.
 * Per IHO / 2M-01 §2.6.5.1 — written to Excel as a **negative** allowance [m].
 */

export const PPLAN_CATZOC_CODES = ['A1', 'A2', 'B', 'C', 'D', 'U'] as const;
export type PplanCatzocCode = (typeof PPLAN_CATZOC_CODES)[number];

export const PPLAN_CATZOC_LABELS: Record<PplanCatzocCode, string> = {
  A1: 'A1 (−0.50 + 1% depth)',
  A2: 'A2 (−1.00 + 2% depth)',
  B: 'B (−1.00 + 2% depth)',
  C: 'C (−2.00 + 5% depth)',
  D: 'D (worse than C — user)',
  U: 'U (unassessed — user)',
};

/** Parse a chart-depth string; empty / invalid → null. */
export function parsePplanChartDepthM(raw: string | number | null | undefined): number | null {
  if (raw == null || raw === '') return null;
  const n =
    typeof raw === 'number'
      ? raw
      : Number(
          String(raw)
            .trim()
            .replace(',', '.'),
        );
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Depth accuracy as a **negative** metres value for Excel CATZOC cell.
 * A1 / A2 / B / C use the standard IHO table; D / U return null (user fills).
 */
export function pplanCatzocAllowanceM(
  code: PplanCatzocCode | string | null | undefined,
  chartDepthM: number | null,
): number | null {
  const c = String(code ?? '')
    .trim()
    .toUpperCase();
  if (!c || chartDepthM == null || !Number.isFinite(chartDepthM) || chartDepthM < 0) {
    return null;
  }
  switch (c) {
    case 'A1':
      return -(0.5 + 0.01 * chartDepthM);
    case 'A2':
    case 'B':
      return -(1.0 + 0.02 * chartDepthM);
    case 'C':
      return -(2.0 + 0.05 * chartDepthM);
    case 'D':
    case 'U':
      return null;
    default:
      return null;
  }
}

/** Round to 2 decimals for display / Excel write. */
export function formatPplanCatzocAllowance(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return '';
  return value.toFixed(2);
}

export function normalizePplanCatzocCode(raw: unknown): PplanCatzocCode {
  const c = String(raw ?? '')
    .trim()
    .toUpperCase();
  if ((PPLAN_CATZOC_CODES as readonly string[]).includes(c)) {
    return c as PplanCatzocCode;
  }
  return 'A1';
}
