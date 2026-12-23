/** One HW or LW event on the Voyage Plan §1.21 grid. */
export interface PplanTideEvent {
  kind: 'HW' | 'LW';
  time: string;
  heightM: string;
}

export interface PplanTideDay {
  /** `dd.mm.yyyy` as printed by TotalTide. */
  date: string;
  events: PplanTideEvent[];
}

export interface PplanTideHourlyPoint {
  date: string;
  time: string;
  heightM: string;
}

/** Parsed Admiralty TotalTide table(s) for the current voyage. */
export interface PplanTideTable {
  station: string;
  sourceHwLw: string;
  sourceHourly: string;
  days: PplanTideDay[];
  hourly: PplanTideHourlyPoint[];
}

export const PPLAN_TIDE_WORD_DAYS = 5;
export const PPLAN_TIDE_WORD_COLS = 5;

export function createEmptyPplanTideTable(): PplanTideTable {
  return {
    station: '',
    sourceHwLw: '',
    sourceHourly: '',
    days: [],
    hourly: [],
  };
}

function str(v: unknown): string {
  return String(v ?? '').trim();
}

function normalizeEvent(raw: unknown): PplanTideEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<PplanTideEvent>;
  const kind = r.kind === 'LW' ? 'LW' : r.kind === 'HW' ? 'HW' : null;
  const time = str(r.time);
  const heightM = str(r.heightM);
  if (!kind || !time) return null;
  return { kind, time, heightM };
}

function normalizeDay(raw: unknown): PplanTideDay | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<PplanTideDay>;
  const date = str(r.date);
  if (!date) return null;
  const events = Array.isArray(r.events)
    ? r.events.map(normalizeEvent).filter((e): e is PplanTideEvent => !!e)
    : [];
  return { date, events };
}

function normalizeHourly(raw: unknown): PplanTideHourlyPoint | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<PplanTideHourlyPoint>;
  const date = str(r.date);
  const time = str(r.time);
  const heightM = str(r.heightM);
  if (!date || !time || !heightM) return null;
  return { date, time, heightM };
}

export function normalizePplanTideTable(raw: unknown): PplanTideTable {
  const d = createEmptyPplanTideTable();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<PplanTideTable>;
  return {
    station: str(r.station),
    sourceHwLw: str(r.sourceHwLw),
    sourceHourly: str(r.sourceHourly),
    days: Array.isArray(r.days)
      ? r.days.map(normalizeDay).filter((day): day is PplanTideDay => !!day)
      : [],
    hourly: Array.isArray(r.hourly)
      ? r.hourly.map(normalizeHourly).filter((p): p is PplanTideHourlyPoint => !!p)
      : [],
  };
}

export function formatPplanTideEvent(ev: PplanTideEvent): string {
  const h = ev.heightM.trim();
  return h ? `${ev.time} / ${h}` : ev.time;
}

export function formatPplanTideShortDate(date: string): string {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(date.trim());
  return m ? `${m[1]}.${m[2]}` : date.trim();
}

export function pplanTideTableHasData(t: PplanTideTable): boolean {
  return t.days.some((d) => d.events.length) || t.hourly.length > 0;
}
