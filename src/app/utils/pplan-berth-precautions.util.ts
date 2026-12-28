/** §1.20 Precautions at berth next port. Named lines default to N/A. Extra Other lines stay blank. */
export const PPLAN_BERTH_NA = 'N/A';

export const PPLAN_BERTH_VALUE_KEYS = [
  'watch',
  'security',
  'stowaways',
  'garbage',
  'bunkers',
  'others',
] as const;

export type PplanBerthValueKey = (typeof PPLAN_BERTH_VALUE_KEYS)[number];

export const PPLAN_BERTH_LIST_IDS = [
  ...PPLAN_BERTH_VALUE_KEYS,
  'extraLabel',
  'extraValue',
] as const;

export type PplanBerthListId = (typeof PPLAN_BERTH_LIST_IDS)[number];

export const PPLAN_BERTH_EXTRA_COUNT = 3;

export interface PplanBerthExtraRow {
  label: string;
  value: string;
}

export interface PplanBerthPrecautions {
  watch: string;
  security: string;
  stowaways: string;
  garbage: string;
  bunkers: string;
  others: string;
  extras: PplanBerthExtraRow[];
}

export type PplanBerthOptionLists = Record<PplanBerthListId, string[]>;

export const PPLAN_BERTH_VALUE_LABELS: Record<PplanBerthValueKey, string> = {
  watch: 'Specific watch arrangements',
  security: 'Specific security arrangements',
  stowaways: 'Stowaways / Drug smuggling expected',
  garbage: 'Garbage regulations',
  bunkers: 'Bunkers/Sludge to be taken/disposed',
  others: 'Others',
};

function text(raw: unknown): string {
  return String(raw ?? '').trim();
}

export function pplanBerthWordText(raw: unknown): string {
  return text(raw) || PPLAN_BERTH_NA;
}

export function createDefaultPplanBerthPrecautions(): PplanBerthPrecautions {
  return {
    watch: PPLAN_BERTH_NA,
    security: PPLAN_BERTH_NA,
    stowaways: PPLAN_BERTH_NA,
    garbage: PPLAN_BERTH_NA,
    bunkers: PPLAN_BERTH_NA,
    others: PPLAN_BERTH_NA,
    extras: Array.from({ length: PPLAN_BERTH_EXTRA_COUNT }, () => ({
      label: '',
      value: '',
    })),
  };
}

export function createDefaultPplanBerthOptionLists(): PplanBerthOptionLists {
  return {
    watch: [PPLAN_BERTH_NA],
    security: [PPLAN_BERTH_NA],
    stowaways: [PPLAN_BERTH_NA],
    garbage: [PPLAN_BERTH_NA],
    bunkers: [PPLAN_BERTH_NA],
    others: [PPLAN_BERTH_NA],
    extraLabel: [PPLAN_BERTH_NA],
    extraValue: [PPLAN_BERTH_NA],
  };
}

/** Missing field → N/A. An explicit blank stays blank until the Word fill. */
function berthField(raw: unknown, present: boolean): string {
  if (!present) return PPLAN_BERTH_NA;
  return text(raw);
}

export function normalizePplanBerthPrecautions(raw: unknown): PplanBerthPrecautions {
  const d = createDefaultPplanBerthPrecautions();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<PplanBerthPrecautions>;
  const extrasRaw = Array.isArray(r.extras) ? r.extras : null;
  return {
    watch: berthField(r.watch, 'watch' in r),
    security: berthField(r.security, 'security' in r),
    stowaways: berthField(r.stowaways, 'stowaways' in r),
    garbage: berthField(r.garbage, 'garbage' in r),
    bunkers: berthField(r.bunkers, 'bunkers' in r),
    others: berthField(r.others, 'others' in r),
    extras: d.extras.map((fallback, i) => {
      const row = extrasRaw?.[i];
      if (!row || typeof row !== 'object') return fallback;
      const label = text(row.label);
      const value = text(row.value);
      // Earlier plans stored the unused Other lines as N/A. Leave those blank.
      if (label === PPLAN_BERTH_NA && value === PPLAN_BERTH_NA) return fallback;
      return { label, value };
    }),
  };
}

function normalizeOptionList(raw: unknown): string[] {
  const out = [PPLAN_BERTH_NA];
  const seen = new Set([PPLAN_BERTH_NA.toLowerCase()]);
  if (!Array.isArray(raw)) return out;
  for (const item of raw) {
    const value = text(item);
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}

export function normalizePplanBerthOptionLists(raw: unknown): PplanBerthOptionLists {
  const d = createDefaultPplanBerthOptionLists();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<Record<PplanBerthListId, unknown>>;
  const out = createDefaultPplanBerthOptionLists();
  for (const id of PPLAN_BERTH_LIST_IDS) {
    out[id] = normalizeOptionList(r[id]);
  }
  return out;
}

export function addPplanBerthOption(list: readonly string[], value: string): string[] {
  const next = normalizeOptionList(list);
  const trimmed = text(value);
  if (!trimmed) return next;
  if (next.some((item) => item.toLowerCase() === trimmed.toLowerCase())) return next;
  return [...next, trimmed];
}

export function removePplanBerthOption(list: readonly string[], value: string): string[] {
  const trimmed = text(value);
  if (!trimmed || trimmed.toLowerCase() === PPLAN_BERTH_NA.toLowerCase()) {
    return normalizeOptionList(list);
  }
  return normalizeOptionList(list.filter((item) => item.toLowerCase() !== trimmed.toLowerCase()));
}

/** Dropdown choices: saved list plus the current value when it is not saved yet. */
export function pplanBerthChoices(list: readonly string[], current: string): string[] {
  const choices = normalizeOptionList(list);
  const value = text(current);
  if (value && !choices.some((item) => item.toLowerCase() === value.toLowerCase())) {
    choices.push(value);
  }
  return choices;
}

export function buildPplanBerthPrecautionWrites(
  precautions: PplanBerthPrecautions | null | undefined,
): Array<{ name: string; occ: number; value: string }> {
  const filled = normalizePplanBerthPrecautions(precautions);
  const extras = filled.extras;
  return [
    { name: 'Text85', occ: 0, value: pplanBerthWordText(filled.watch) },
    { name: 'Text85', occ: 1, value: pplanBerthWordText(filled.security) },
    { name: 'Text86', occ: 0, value: pplanBerthWordText(filled.stowaways) },
    { name: 'Text87', occ: 0, value: pplanBerthWordText(filled.garbage) },
    { name: 'Text88', occ: 0, value: pplanBerthWordText(filled.bunkers) },
    { name: 'Text89', occ: 0, value: pplanBerthWordText(filled.others) },
    { name: 'Text149', occ: 0, value: text(extras[0]?.label) },
    { name: 'Text89', occ: 1, value: text(extras[0]?.value) },
    { name: 'Text149', occ: 1, value: text(extras[1]?.label) },
    { name: 'Text89', occ: 2, value: text(extras[1]?.value) },
    { name: 'Text149', occ: 2, value: text(extras[2]?.label) },
    { name: 'Text89', occ: 3, value: text(extras[2]?.value) },
  ];
}
