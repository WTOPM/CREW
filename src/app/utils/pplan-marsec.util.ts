/** §1.7 Ship security (ISPS) — MARSEC level for the voyage plan. */

export const PPLAN_MARSEC_LEVELS = ['1', '2', '3'] as const;
export type PplanMarsecLevel = (typeof PPLAN_MARSEC_LEVELS)[number];

export const PPLAN_MARSEC_DESCRIPTIONS: Record<PplanMarsecLevel, string> = {
  '1': 'normal security, routine protective measures',
  '2': 'heightened security, additional protective measures',
  '3': 'exceptional security, incident probable or imminent',
};

export function normalizePplanMarsecLevel(raw: unknown): PplanMarsecLevel {
  const s = String(raw ?? '').trim();
  if (s === '2' || s === '3') return s;
  return '1';
}

/** Text written into Voyage Plan §1.7. */
export function formatPplanMarsecWordText(raw: unknown): string {
  const level = normalizePplanMarsecLevel(raw);
  return `MARSEC ${level} — ${PPLAN_MARSEC_DESCRIPTIONS[level]}`;
}

export function pplanMarsecOptionLabel(level: PplanMarsecLevel): string {
  return `${level} — ${PPLAN_MARSEC_DESCRIPTIONS[level]}`;
}
