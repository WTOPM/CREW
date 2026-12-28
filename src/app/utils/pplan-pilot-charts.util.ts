/** §1.9 Pilot / Routeing Charts. No paper charts and no AVCS: default N/A. */
export const PPLAN_PILOT_CHARTS_NA = 'N/A';

const PLACEHOLDER = 'pilot charts';

function text(raw: unknown): string {
  return String(raw ?? '').trim();
}

/** Empty and the old placeholder become N/A. A saved choice stays. */
export function pplanPilotChartValue(raw: unknown): string {
  const value = text(raw);
  if (!value || value.toLowerCase() === PLACEHOLDER) return PPLAN_PILOT_CHARTS_NA;
  return value;
}

export function pplanPilotChartNeedsFill(raw: unknown): boolean {
  const value = text(raw);
  return !value || value.toLowerCase() === PLACEHOLDER;
}

export function createDefaultPplanPilotChartOptions(): string[] {
  return [PPLAN_PILOT_CHARTS_NA];
}

export function normalizePplanPilotChartOptions(raw: unknown, current = ''): string[] {
  const out = [PPLAN_PILOT_CHARTS_NA];
  const seen = new Set([PPLAN_PILOT_CHARTS_NA.toLowerCase()]);
  const items = Array.isArray(raw) ? raw : [];
  for (const item of [...items, current]) {
    const value = text(item);
    if (!value || value.toLowerCase() === PLACEHOLDER) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}

export function addPplanPilotChartOption(list: readonly string[], value: string): string[] {
  return normalizePplanPilotChartOptions([...list, value]);
}

export function removePplanPilotChartOption(list: readonly string[], value: string): string[] {
  const trimmed = text(value);
  if (!trimmed || trimmed.toLowerCase() === PPLAN_PILOT_CHARTS_NA.toLowerCase()) {
    return normalizePplanPilotChartOptions(list);
  }
  return normalizePplanPilotChartOptions(
    list.filter((item) => item.toLowerCase() !== trimmed.toLowerCase()),
  );
}

/** Dropdown choices: saved list plus the current value when it is not saved yet. */
export function pplanPilotChartChoices(list: readonly string[], current: string): string[] {
  return normalizePplanPilotChartOptions(list, pplanPilotChartValue(current));
}
