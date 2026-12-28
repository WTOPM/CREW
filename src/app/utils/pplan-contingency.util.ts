import { buildPplanEcpContingencyLines } from './pplan-ecp.util';

export const PPLAN_CONTINGENCY_LINE_COUNT = 4;

export type PplanContingencyLines = [string, string, string, string];

function text(raw: unknown): string {
  return String(raw ?? '').trim();
}

/** Four Word lines for §1.11. Empty lines stay empty. */
export function normalizePplanContingencyLines(raw: unknown): PplanContingencyLines {
  const src = Array.isArray(raw) ? raw : [];
  return [0, 1, 2, 3].map((i) => text(src[i])) as PplanContingencyLines;
}

/** §1.11 refers to the company SMS Emergency Contingency Plan and its action checklists. */
export function buildPplanContingencyLines(): PplanContingencyLines {
  return buildPplanEcpContingencyLines();
}

/** Replace plan-filled lines. Keep the officer's text once the block is manual. */
export function applyPplanContingencyAuto(
  current: readonly string[],
  auto: PplanContingencyLines,
  manual: boolean,
): PplanContingencyLines {
  const lines = normalizePplanContingencyLines(current);
  if (manual) return lines;
  return auto;
}

export function buildPplanContingencyWrites(
  lines: readonly string[],
): Array<{ name: string; occ: number; value: string }> {
  const filled = normalizePplanContingencyLines(lines);
  return [
    { name: 'Text33', occ: 0, value: filled[0] },
    { name: 'Text34', occ: 0, value: filled[1] },
    { name: 'Text34', occ: 1, value: filled[2] },
    { name: 'Text35', occ: 0, value: filled[3] },
  ];
}
