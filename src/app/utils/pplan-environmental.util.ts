/** §1.12 Environmental considerations. Word table holds 10 Special Area rows. */
export const PPLAN_ENVIRONMENTAL_ROW_CAP = 10;
export const PPLAN_ENVIRONMENTAL_MEASURE_COUNT = 3;

export type PplanEnvironmentalZoneKind = 'special' | 'pssa' | 'custom';

export interface PplanEnvironmentalZone {
  id: string;
  name: string;
  kind: PplanEnvironmentalZoneKind;
  annexI: boolean;
  annexV: boolean;
  annexVI: boolean;
  builtin: boolean;
}

export interface PplanEnvironmentalRow {
  zoneId: string;
  name: string;
  enterAt: string;
  leaveAt: string;
  annexI: boolean;
  annexV: boolean;
  annexVI: boolean;
}

export type PplanEnvironmentalMeasures = [string, string, string];

export interface PplanEnvironmental {
  rows: PplanEnvironmentalRow[];
  /** Officer confirms Ch. Eng. was advised for Annex I and/or Annex VI. */
  chEngAdvised: boolean;
  /** Printed §1.12 route statement. */
  routeConsidersProtection: boolean;
  measures: PplanEnvironmentalMeasures;
  measuresManual: boolean;
}

/**
 * NP100 §10.5 Special Areas, mapped to the three form columns.
 * Annex IV is not a form column. Mediterranean Annex VI follows the NP100
 * SOx ECA date of May 2025.
 */
const SPECIAL_AREAS: Array<Omit<PplanEnvironmentalZone, 'kind' | 'builtin'>> = [
  { id: 'sa-mediterranean', name: 'The Mediterranean Sea area', annexI: true, annexV: true, annexVI: true },
  { id: 'sa-baltic', name: 'The Baltic Sea area', annexI: true, annexV: true, annexVI: true },
  { id: 'sa-black', name: 'The Black Sea area', annexI: true, annexV: true, annexVI: false },
  { id: 'sa-red', name: 'The Red Sea area', annexI: true, annexV: true, annexVI: false },
  { id: 'sa-gulfs', name: "The 'Gulfs' area", annexI: true, annexV: true, annexVI: false },
  { id: 'sa-aden', name: 'The Gulf of Aden area', annexI: true, annexV: false, annexVI: false },
  { id: 'sa-antarctic', name: 'The Antarctic area', annexI: true, annexV: true, annexVI: false },
  { id: 'sa-nweurope', name: 'The North-West European Waters', annexI: true, annexV: false, annexVI: false },
  { id: 'sa-oman', name: 'The Oman area of the Arabian Sea', annexI: true, annexV: false, annexVI: false },
  { id: 'sa-northsea', name: 'The North Sea area', annexI: false, annexV: true, annexVI: true },
  { id: 'sa-caribbean', name: 'The Wider Caribbean Region', annexI: false, annexV: true, annexVI: false },
  { id: 'sa-southafrica', name: 'The Southern South African waters', annexI: true, annexV: false, annexVI: false },
  { id: 'sa-nameca', name: 'The North American Emission Control Area', annexI: false, annexV: false, annexVI: true },
  { id: 'sa-uscarib', name: 'The United States Caribbean Sea ECA', annexI: false, annexV: false, annexVI: true },
];

/**
 * NP100 §9.16 designated PSSAs. Annex ticks stay clear: PSSA limits are not
 * Special Area limits. Baltic Sea area is already the Special Area above.
 */
const PSSA_ZONES: Array<Omit<PplanEnvironmentalZone, 'kind' | 'builtin' | 'annexI' | 'annexV' | 'annexVI'>> = [
  { id: 'pssa-gbr', name: 'Great Barrier Reef, Torres Strait and Coral Sea' },
  { id: 'pssa-sabana', name: 'Sabana-Camagüey Archipelago' },
  { id: 'pssa-malpelo', name: 'Malpelo Island' },
  { id: 'pssa-florida', name: 'Florida Keys' },
  { id: 'pssa-wadden', name: 'Wadden Sea' },
  { id: 'pssa-paracas', name: 'Paracas National Reserve' },
  { id: 'pssa-weurope', name: 'Western European Waters' },
  { id: 'pssa-canary', name: 'Canary Islands' },
  { id: 'pssa-galapagos', name: 'Galapagos Archipelago' },
  { id: 'pssa-papahana', name: 'Papahānaumokuākea Marine National Monument' },
  { id: 'pssa-bonifacio', name: 'Strait of Bonifacio' },
  { id: 'pssa-saba', name: 'Saba Bank' },
  { id: 'pssa-jomard', name: 'Jomard Entrance' },
  { id: 'pssa-tubbataha', name: 'Tubbataha Reefs Natural Park' },
];

/** Word §1.12 name / enter / leave fields, in table order. */
export const PPLAN_ENVIRONMENTAL_WORD_ROWS: Array<{
  nameOcc: number;
  enter: string;
  leave: string;
  annexI: { name: string; occ: number };
  annexV: { name: string; occ: number };
  annexVI: { name: string; occ: number };
}> = [
  rowWord(8, 'Text151', 'Text152', ['Kontrollkästchen12', 0], ['Kontrollkästchen17', 0], ['Kontrollkästchen18', 0]),
  rowWord(9, 'Text154', 'Text153', ['Kontrollkästchen13', 0], ['Kontrollkästchen16', 0], ['Kontrollkästchen19', 0]),
  rowWord(10, 'Text155', 'Text170', ['Kontrollkästchen14', 0], ['Kontrollkästchen15', 0], ['Kontrollkästchen20', 0]),
  rowWord(11, 'Text156', 'Text169', ['Kontrollkästchen14', 1], ['Kontrollkästchen15', 1], ['Kontrollkästchen20', 1]),
  rowWord(12, 'Text157', 'Text168', ['Kontrollkästchen14', 2], ['Kontrollkästchen15', 2], ['Kontrollkästchen20', 2]),
  rowWord(13, 'Text158', 'Text167', ['Kontrollkästchen14', 3], ['Kontrollkästchen15', 3], ['Kontrollkästchen20', 3]),
  rowWord(14, 'Text159', 'Text166', ['Kontrollkästchen14', 4], ['Kontrollkästchen15', 4], ['Kontrollkästchen20', 4]),
  rowWord(15, 'Text160', 'Text165', ['Kontrollkästchen14', 5], ['Kontrollkästchen15', 5], ['Kontrollkästchen20', 5]),
  rowWord(16, 'Text161', 'Text164', ['Kontrollkästchen14', 6], ['Kontrollkästchen15', 6], ['Kontrollkästchen20', 6]),
  rowWord(17, 'Text162', 'Text163', ['Kontrollkästchen14', 7], ['Kontrollkästchen15', 7], ['Kontrollkästchen20', 7]),
];

function rowWord(
  nameOcc: number,
  enter: string,
  leave: string,
  annexI: [string, number],
  annexV: [string, number],
  annexVI: [string, number],
): (typeof PPLAN_ENVIRONMENTAL_WORD_ROWS)[number] {
  return {
    nameOcc,
    enter,
    leave,
    annexI: { name: annexI[0], occ: annexI[1] },
    annexV: { name: annexV[0], occ: annexV[1] },
    annexVI: { name: annexVI[0], occ: annexVI[1] },
  };
}

function text(raw: unknown): string {
  return String(raw ?? '').trim();
}

function flag(raw: unknown): boolean {
  return raw === true;
}

function kindOf(raw: unknown): PplanEnvironmentalZoneKind {
  return raw === 'special' || raw === 'pssa' || raw === 'custom' ? raw : 'custom';
}

export function createDefaultPplanEnvironmentalZones(): PplanEnvironmentalZone[] {
  return [
    ...SPECIAL_AREAS.map((zone) => ({ ...zone, kind: 'special' as const, builtin: true })),
    ...PSSA_ZONES.map((zone) => ({
      ...zone,
      kind: 'pssa' as const,
      annexI: false,
      annexV: false,
      annexVI: false,
      builtin: true,
    })),
  ];
}

/** NP100 standard lines. Times and zone choice stay with the officer. */
export function buildPplanEnvironmentalMeasures(): PplanEnvironmentalMeasures {
  return [
    'Comply with the MARPOL rules of each transited Special Area.',
    'In an Annex VI ECA use fuel oil with sulphur not exceeding 0.10% m/m.',
    'PSSA limits are shown on charts and are not Special Area limits.',
  ];
}

export function createEmptyPplanEnvironmentalRow(): PplanEnvironmentalRow {
  return {
    zoneId: '',
    name: '',
    enterAt: '',
    leaveAt: '',
    annexI: false,
    annexV: false,
    annexVI: false,
  };
}

export function createDefaultPplanEnvironmental(): PplanEnvironmental {
  return {
    rows: [],
    chEngAdvised: false,
    routeConsidersProtection: true,
    measures: buildPplanEnvironmentalMeasures(),
    measuresManual: false,
  };
}

function normalizeZone(raw: unknown): PplanEnvironmentalZone | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<PplanEnvironmentalZone>;
  const name = text(r.name);
  const id = text(r.id);
  if (!name || !id) return null;
  return {
    id,
    name,
    kind: kindOf(r.kind),
    annexI: flag(r.annexI),
    annexV: flag(r.annexV),
    annexVI: flag(r.annexVI),
    builtin: r.builtin === true,
  };
}

function normalizeRow(raw: unknown): PplanEnvironmentalRow {
  const empty = createEmptyPplanEnvironmentalRow();
  if (!raw || typeof raw !== 'object') return empty;
  const r = raw as Partial<PplanEnvironmentalRow>;
  return {
    zoneId: text(r.zoneId),
    name: text(r.name),
    enterAt: text(r.enterAt),
    leaveAt: text(r.leaveAt),
    annexI: flag(r.annexI),
    annexV: flag(r.annexV),
    annexVI: flag(r.annexVI),
  };
}

export function normalizePplanEnvironmentalMeasures(raw: unknown): PplanEnvironmentalMeasures {
  const src = Array.isArray(raw) ? raw : [];
  return [0, 1, 2].map((i) => text(src[i])) as PplanEnvironmentalMeasures;
}

export function normalizePplanEnvironmentalZones(raw: unknown): PplanEnvironmentalZone[] {
  const saved = Array.isArray(raw)
    ? raw.map(normalizeZone).filter((zone): zone is PplanEnvironmentalZone => !!zone)
    : [];
  const byId = new Map(saved.map((zone) => [zone.id, zone]));
  const out: PplanEnvironmentalZone[] = [];
  for (const builtin of createDefaultPplanEnvironmentalZones()) {
    const prev = byId.get(builtin.id);
    out.push(
      prev
        ? {
            ...builtin,
            name: prev.name || builtin.name,
            annexI: prev.annexI,
            annexV: prev.annexV,
            annexVI: prev.annexVI,
          }
        : builtin,
    );
    byId.delete(builtin.id);
  }
  for (const zone of saved) {
    if (zone.builtin || out.some((item) => item.id === zone.id)) continue;
    if (out.some((item) => item.name.toLowerCase() === zone.name.toLowerCase())) continue;
    out.push({ ...zone, kind: 'custom', builtin: false });
  }
  return out;
}

export function normalizePplanEnvironmental(raw: unknown): PplanEnvironmental {
  const d = createDefaultPplanEnvironmental();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<PplanEnvironmental>;
  const manual = r.measuresManual === true;
  const measures = normalizePplanEnvironmentalMeasures(r.measures);
  const rows = Array.isArray(r.rows)
    ? r.rows.map(normalizeRow).slice(0, PPLAN_ENVIRONMENTAL_ROW_CAP)
    : [];
  return {
    rows,
    chEngAdvised: r.chEngAdvised === true,
    routeConsidersProtection: r.routeConsidersProtection !== false,
    measures: manual || measures.some((line) => line) ? measures : d.measures,
    measuresManual: manual,
  };
}

export function applyPplanEnvironmentalZone(
  row: PplanEnvironmentalRow,
  zone: PplanEnvironmentalZone | undefined,
): PplanEnvironmentalRow {
  if (!zone) {
    return { ...row, zoneId: '', name: row.name };
  }
  return {
    ...row,
    zoneId: zone.id,
    name: zone.name,
    annexI: zone.annexI,
    annexV: zone.annexV,
    annexVI: zone.annexVI,
  };
}

export function addPplanEnvironmentalZone(
  zones: readonly PplanEnvironmentalZone[],
  input: { name: string; annexI: boolean; annexV: boolean; annexVI: boolean },
): PplanEnvironmentalZone[] {
  const name = text(input.name);
  if (!name) return [...zones];
  if (zones.some((zone) => zone.name.toLowerCase() === name.toLowerCase())) return [...zones];
  return [
    ...zones,
    {
      id: `zone-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      kind: 'custom',
      annexI: input.annexI,
      annexV: input.annexV,
      annexVI: input.annexVI,
      builtin: false,
    },
  ];
}

export function removePplanEnvironmentalZone(
  zones: readonly PplanEnvironmentalZone[],
  id: string,
): PplanEnvironmentalZone[] {
  return zones.filter((zone) => zone.id !== id || zone.builtin);
}

export function pplanEnvironmentalRowFilled(row: PplanEnvironmentalRow): boolean {
  return !!(row.name || row.enterAt || row.leaveAt || row.annexI || row.annexV || row.annexVI);
}

export function pplanEnvironmentalSummary(block: PplanEnvironmental): string {
  const names = block.rows.map((row) => row.name).filter(Boolean);
  if (!names.length) return 'No zone selected';
  if (names.length === 1) return names[0]!;
  return `${names.length} zones`;
}

export function pplanEnvironmentalGaps(block: PplanEnvironmental): string[] {
  const gaps: string[] = [];
  const filled = block.rows.filter(pplanEnvironmentalRowFilled);
  if (!filled.length) {
    gaps.push('select a Special Area or PSSA if the route transits one');
    return gaps;
  }
  filled.forEach((row, index) => {
    if (!row.name) gaps.push(`row ${index + 1} name`);
    if (!row.enterAt) gaps.push(`${row.name || `row ${index + 1}`} enter time`);
    if (!row.leaveAt) gaps.push(`${row.name || `row ${index + 1}`} leave time`);
  });
  if (filled.some((row) => row.annexI || row.annexVI) && !block.chEngAdvised) {
    gaps.push('Ch. Eng. advised');
  }
  return gaps;
}

export function buildPplanEnvironmentalWrites(block: PplanEnvironmental): {
  texts: Array<{ name: string; occ: number; value: string }>;
  checks: Array<{ name: string; occ: number; checked: boolean }>;
} {
  const env = normalizePplanEnvironmental(block);
  const texts: Array<{ name: string; occ: number; value: string }> = [];
  const checks: Array<{ name: string; occ: number; checked: boolean }> = [];
  PPLAN_ENVIRONMENTAL_WORD_ROWS.forEach((fields, index) => {
    const row = env.rows[index] ?? createEmptyPplanEnvironmentalRow();
    texts.push({ name: 'Text2', occ: fields.nameOcc, value: row.name });
    texts.push({ name: fields.enter, occ: 0, value: row.enterAt });
    texts.push({ name: fields.leave, occ: 0, value: row.leaveAt });
    checks.push({ name: fields.annexI.name, occ: fields.annexI.occ, checked: row.annexI });
    checks.push({ name: fields.annexV.name, occ: fields.annexV.occ, checked: row.annexV });
    checks.push({ name: fields.annexVI.name, occ: fields.annexVI.occ, checked: row.annexVI });
  });
  checks.push({ name: 'Kontrollkästchen9', occ: 0, checked: env.chEngAdvised });
  checks.push({ name: 'Kontrollkästchen11', occ: 0, checked: env.routeConsidersProtection });
  texts.push({ name: 'Text33', occ: 1, value: env.measures[0] });
  texts.push({ name: 'Text34', occ: 2, value: env.measures[1] });
  texts.push({ name: 'Text34', occ: 3, value: env.measures[2] });
  return { texts, checks };
}
