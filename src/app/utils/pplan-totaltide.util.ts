import { loadPdfJs } from './crew-list-pdfjs.util';
import {
  createEmptyPplanTideTable,
  formatPplanTideEvent,
  formatPplanTideShortDate,
  PPLAN_TIDE_WORD_DAYS,
  type PplanTideDay,
  type PplanTideEvent,
  type PplanTideHourlyPoint,
  type PplanTideTable,
} from '../models/pplan-tide.models';

export type TotalTideTextItem = { str: string; x: number; y: number };

export type TotalTideKind = 'hwlw' | 'hourly';

export interface TotalTideParseResult {
  kind: TotalTideKind;
  table: PplanTideTable;
}

const DATE_RE = /^(\d{2})\.(\d{2})\.(\d{4})$/;
const TIME_RE = /^(\d{2}):(\d{2})$/;
const HEIGHT_RE = /^(-?\d+(?:[.,]\d+)?)\s*m$/i;

function copyPdfBytes(bytes: Uint8Array): Uint8Array {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

function formatHeightM(raw: string | number): string {
  const n = typeof raw === 'number' ? raw : Number(String(raw).trim().replace(',', '.'));
  if (!Number.isFinite(n)) return '';
  return n.toFixed(1);
}

function parseHeightToken(str: string): string {
  const m = HEIGHT_RE.exec(str.trim());
  return m ? formatHeightM(m[1]!) : '';
}

function dateSortKey(date: string): number {
  const m = DATE_RE.exec(date);
  if (!m) return 0;
  return Number(`${m[3]}${m[2]}${m[1]}`);
}

function timeToMinutes(time: string): number {
  const m = TIME_RE.exec(time);
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

function isoToTotalTideDate(iso: string): string {
  const raw = String(iso ?? '').trim();
  const isoM = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (isoM) return `${isoM[3]}.${isoM[2]}.${isoM[1]}`;
  const dmy = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(raw);
  return dmy ? raw : '';
}

function tideDateUtcMs(date: string): number {
  const m = DATE_RE.exec(date.trim());
  if (!m) return NaN;
  return Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
}

function stationFromItems(items: TotalTideTextItem[]): string {
  const hit = items.find((it) => /^\d{3,5}\s+\S/.test(it.str.trim()));
  return hit?.str.trim() ?? '';
}

function clusterBy<T>(rows: T[], key: (row: T) => number, tol: number): T[][] {
  const sorted = [...rows].sort((a, b) => key(a) - key(b));
  const groups: T[][] = [];
  for (const row of sorted) {
    const last = groups[groups.length - 1];
    if (last && Math.abs(key(row) - key(last[0]!)) <= tol) last.push(row);
    else groups.push([row]);
  }
  return groups;
}

function nearestHeight(
  timeItem: TotalTideTextItem,
  heights: TotalTideTextItem[],
): string {
  let best: TotalTideTextItem | null = null;
  let bestDx = Infinity;
  for (const h of heights) {
    if (Math.abs(h.y - timeItem.y) > 6) continue;
    const dx = h.x - timeItem.x;
    if (dx < -4) continue;
    if (dx < bestDx) {
      bestDx = dx;
      best = h;
    }
  }
  return best ? parseHeightToken(best.str) : '';
}

function detectKind(items: TotalTideTextItem[]): TotalTideKind | null {
  const hasHigh = items.some((it) => it.str.trim() === 'High');
  const hasLow = items.some((it) => it.str.trim() === 'Low');
  if (hasHigh && hasLow) return 'hwlw';
  const hourlyTimes = items.filter((it) => /^\d{2}:00$/.test(it.str.trim())).length;
  if (hourlyTimes >= 8) return 'hourly';
  return null;
}

function parseHwLw(items: TotalTideTextItem[], sourceName: string): PplanTideTable {
  const dates = items.filter((it) => DATE_RE.test(it.str.trim()));
  const bands = clusterBy(dates, (d) => d.y, 8).sort((a, b) => b[0]!.y - a[0]!.y);
  const days: PplanTideDay[] = [];

  for (let b = 0; b < bands.length; b++) {
    const band = [...bands[b]!].sort((a, c) => a.x - c.x);
    const yTop = band[0]!.y;
    const yBottom = b + 1 < bands.length ? bands[b + 1]![0]!.y + 8 : 50;
    for (let i = 0; i < band.length; i++) {
      const dateItem = band[i]!;
      const xLeft = i === 0 ? dateItem.x - 40 : (band[i - 1]!.x + dateItem.x) / 2;
      const xRight =
        i + 1 < band.length ? (dateItem.x + band[i + 1]!.x) / 2 : dateItem.x + 90;
      const inCol = items.filter(
        (it) => it.x >= xLeft && it.x < xRight && it.y < yTop - 4 && it.y > yBottom,
      );
      const times = inCol.filter((it) => TIME_RE.test(it.str.trim()));
      const heights = inCol.filter((it) => HEIGHT_RE.test(it.str.trim()));
      const highs = inCol.filter((it) => it.str.trim() === 'High');
      const lows = inCol.filter((it) => it.str.trim() === 'Low');
      const events: PplanTideEvent[] = [];
      for (const t of times) {
        const heightM = nearestHeight(t, heights);
        if (!heightM) continue;
        const high = highs[0];
        const low = lows[0];
        let kind: 'HW' | 'LW' = 'HW';
        if (high && low) {
          kind = Math.abs(t.y - high.y) <= Math.abs(t.y - low.y) ? 'HW' : 'LW';
        } else if (low && !high) {
          kind = 'LW';
        }
        events.push({ kind, time: t.str.trim(), heightM });
      }
      events.sort((a, c) => timeToMinutes(a.time) - timeToMinutes(c.time));
      days.push({ date: dateItem.str.trim(), events });
    }
  }

  days.sort((a, c) => dateSortKey(a.date) - dateSortKey(c.date));
  return {
    ...createEmptyPplanTideTable(),
    station: stationFromItems(items),
    sourceHwLw: sourceName,
    days,
  };
}

function parseHourly(items: TotalTideTextItem[], sourceName: string): PplanTideTable {
  const dates = items
    .filter((it) => DATE_RE.test(it.str.trim()))
    .sort((a, b) => a.x - b.x || b.y - a.y);
  const columns = clusterBy(dates, (d) => d.x, 28);
  const hourly: PplanTideHourlyPoint[] = [];

  for (const col of columns) {
    const ordered = [...col].sort((a, b) => b.y - a.y);
    const xMid = ordered.reduce((s, d) => s + d.x, 0) / ordered.length;
    for (let i = 0; i < ordered.length; i++) {
      const dateItem = ordered[i]!;
      const yTop = dateItem.y;
      const yBottom = i + 1 < ordered.length ? ordered[i + 1]!.y + 6 : 50;
      const inCol = items.filter(
        (it) => Math.abs(it.x - xMid) < 55 && it.y < yTop - 2 && it.y > yBottom,
      );
      const times = inCol.filter((it) => TIME_RE.test(it.str.trim()));
      const heights = inCol.filter((it) => HEIGHT_RE.test(it.str.trim()));
      for (const t of times) {
        const heightM = nearestHeight(t, heights);
        if (!heightM) continue;
        hourly.push({ date: dateItem.str.trim(), time: t.str.trim(), heightM });
      }
    }
  }

  hourly.sort(
    (a, b) => dateSortKey(a.date) - dateSortKey(b.date) || timeToMinutes(a.time) - timeToMinutes(b.time),
  );

  return {
    ...createEmptyPplanTideTable(),
    station: stationFromItems(items),
    sourceHourly: sourceName,
    hourly,
    days: deriveHwLwFromHourly(hourly),
  };
}

/** Local maxima/minima on the hourly curve → approximate HW/LW. */
export function deriveHwLwFromHourly(hourly: PplanTideHourlyPoint[]): PplanTideDay[] {
  const byDate = new Map<string, PplanTideHourlyPoint[]>();
  for (const p of hourly) {
    const list = byDate.get(p.date) ?? [];
    list.push(p);
    byDate.set(p.date, list);
  }
  const days: PplanTideDay[] = [];
  for (const [date, pts] of byDate) {
    const series = [...pts].sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time));
    const events: PplanTideEvent[] = [];
    for (let i = 0; i < series.length; i++) {
      const prev = series[i - 1];
      const cur = series[i]!;
      const next = series[i + 1];
      const h = Number(cur.heightM);
      if (!Number.isFinite(h)) continue;
      const hp = prev ? Number(prev.heightM) : NaN;
      const hn = next ? Number(next.heightM) : NaN;
      const isHw =
        (!prev || h >= hp) && (!next || h >= hn) && (prev || next) && (h > hp || h > hn);
      const isLw =
        (!prev || h <= hp) && (!next || h <= hn) && (prev || next) && (h < hp || h < hn);
      if (isHw) events.push({ kind: 'HW', time: cur.time, heightM: cur.heightM });
      else if (isLw) events.push({ kind: 'LW', time: cur.time, heightM: cur.heightM });
    }
    days.push({ date, events });
  }
  days.sort((a, b) => dateSortKey(a.date) - dateSortKey(b.date));
  return days;
}

export function parseTotalTideItems(
  items: TotalTideTextItem[],
  sourceName = '',
): TotalTideParseResult | null {
  const cleaned = items
    .map((it) => ({ str: String(it.str ?? '').trim(), x: it.x, y: it.y }))
    .filter((it) => it.str);
  const kind = detectKind(cleaned);
  if (!kind) return null;
  const table = kind === 'hwlw' ? parseHwLw(cleaned, sourceName) : parseHourly(cleaned, sourceName);
  if (!table.days.length && !table.hourly.length) return null;
  return { kind, table };
}

export async function extractTotalTideItems(bytes: Uint8Array): Promise<TotalTideTextItem[]> {
  const pdfjs = await loadPdfJs();
  const loadingTask = pdfjs.getDocument({
    data: copyPdfBytes(bytes),
    useSystemFonts: true,
  });
  try {
    const doc = await loadingTask.promise;
    const items: TotalTideTextItem[] = [];
    for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
      const page = await doc.getPage(pageNum);
      const content = await page.getTextContent();
      for (const raw of content.items) {
        if (!('str' in raw)) continue;
        const it = raw as { str?: string; transform?: number[] };
        const str = String(it.str ?? '').trim();
        if (!str || !it.transform) continue;
        items.push({ str, x: it.transform[4] ?? 0, y: it.transform[5] ?? 0 });
      }
    }
    return items;
  } finally {
    try {
      await loadingTask.destroy();
    } catch {
      /* already torn down */
    }
  }
}

export async function parseTotalTidePdf(
  bytes: Uint8Array,
  sourceName = '',
): Promise<TotalTideParseResult | null> {
  const items = await extractTotalTideItems(bytes);
  return parseTotalTideItems(items, sourceName);
}

function sameStation(a: string, b: string): boolean {
  const na = a.trim().toLowerCase();
  const nb = b.trim().toLowerCase();
  if (!na || !nb) return true;
  return na === nb;
}

/** Merge a newly parsed table into the working tide draft. */
export function mergePplanTideTables(
  prev: PplanTideTable,
  incoming: PplanTideTable,
  kind: TotalTideKind,
): PplanTideTable {
  const replace = !sameStation(prev.station, incoming.station) && !!prev.station && !!incoming.station;
  const base = replace ? createEmptyPplanTideTable() : prev;
  if (kind === 'hwlw') {
    return {
      station: incoming.station || base.station,
      sourceHwLw: incoming.sourceHwLw || base.sourceHwLw,
      sourceHourly: replace ? '' : base.sourceHourly,
      days: incoming.days.length ? incoming.days : base.days,
      hourly: replace ? [] : base.hourly,
    };
  }
  return {
    station: incoming.station || base.station,
    sourceHwLw: replace ? '' : base.sourceHwLw,
    sourceHourly: incoming.sourceHourly || base.sourceHourly,
    days: !replace && base.sourceHwLw && base.days.length ? base.days : incoming.days,
    hourly: incoming.hourly,
  };
}

function interpolateLinear(
  points: Array<{ minutes: number; height: number }>,
  minutes: number,
): number | null {
  if (!points.length) return null;
  if (minutes <= points[0]!.minutes) return points[0]!.height;
  const last = points[points.length - 1]!;
  if (minutes >= last.minutes) return last.height;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    if (minutes > b.minutes) continue;
    const span = b.minutes - a.minutes || 1;
    const t = (minutes - a.minutes) / span;
    return a.height + (b.height - a.height) * t;
  }
  return last.height;
}

/** Cosine interpolation between surrounding HW/LW events. */
function interpolateHwLw(days: PplanTideDay[], date: string, minutes: number): number | null {
  const events: Array<{ minutes: number; height: number }> = [];
  const sortedDays = [...days].sort((a, b) => dateSortKey(a.date) - dateSortKey(b.date));
  const dayIndex = sortedDays.findIndex((d) => d.date === date);
  if (dayIndex < 0) return null;
  const pushDay = (day: PplanTideDay | undefined, offset: number) => {
    if (!day) return;
    for (const ev of day.events) {
      const h = Number(ev.heightM);
      if (!Number.isFinite(h)) continue;
      events.push({ minutes: offset + timeToMinutes(ev.time), height: h });
    }
  };
  pushDay(sortedDays[dayIndex - 1], -24 * 60);
  pushDay(sortedDays[dayIndex], 0);
  pushDay(sortedDays[dayIndex + 1], 24 * 60);
  events.sort((a, b) => a.minutes - b.minutes);
  if (events.length < 2) return events[0]?.height ?? null;

  let prev = events[0]!;
  let next = events[events.length - 1]!;
  for (let i = 1; i < events.length; i++) {
    if (events[i]!.minutes >= minutes) {
      prev = events[i - 1]!;
      next = events[i]!;
      break;
    }
  }
  const span = next.minutes - prev.minutes || 1;
  const t = Math.min(1, Math.max(0, (minutes - prev.minutes) / span));
  const eased = (1 - Math.cos(Math.PI * t)) / 2;
  return prev.height + (next.height - prev.height) * eased;
}

export function pplanTideHeightAt(
  table: PplanTideTable,
  dateIso: string,
  time: string,
): string {
  const date = isoToTotalTideDate(dateIso) || (DATE_RE.test(dateIso) ? dateIso : '');
  if (!date) return '';
  const minutes = timeToMinutes(time || '12:00');
  if (table.hourly.length) {
    const pts = table.hourly
      .filter((p) => p.date === date)
      .map((p) => ({ minutes: timeToMinutes(p.time), height: Number(p.heightM) }))
      .filter((p) => Number.isFinite(p.height))
      .sort((a, b) => a.minutes - b.minutes);
    const h = interpolateLinear(pts, minutes);
    if (h != null) return formatHeightM(h);
  }
  const h = interpolateHwLw(table.days, date, minutes);
  return h == null ? '' : formatHeightM(h);
}

export function pplanTideStationMatchesPort(station: string, port: string): boolean {
  const s = station.trim().toLowerCase();
  const p = port.trim().toLowerCase();
  if (!s || !p) return false;
  if (s.includes(p)) return true;
  const name = s.replace(/^\d+\s+/, '').split(',')[0]?.trim() ?? '';
  return !!name && (p.includes(name) || name.includes(p));
}

/**
 * 5 Word columns around ETA at next port, with margin before and after.
 * Only dates present in the dropped TotalTide file are used.
 */
export function selectPplanTideDaysForWord(
  days: PplanTideDay[],
  arrivalDateIso: string,
): PplanTideDay[] {
  const sorted = [...days].sort((a, b) => dateSortKey(a.date) - dateSortKey(b.date));
  const cap = PPLAN_TIDE_WORD_DAYS;
  if (sorted.length <= cap) return sorted;

  const arr = isoToTotalTideDate(arrivalDateIso);
  const arrMs = arr ? tideDateUtcMs(arr) : NaN;
  let arrIdx = arr ? sorted.findIndex((d) => d.date === arr) : -1;
  if (arrIdx < 0 && Number.isFinite(arrMs)) {
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < sorted.length; i++) {
      const ms = tideDateUtcMs(sorted[i]!.date);
      const dist = Number.isFinite(ms) ? Math.abs(ms - arrMs) : Infinity;
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
    arrIdx = best;
  }
  if (arrIdx < 0) return sorted.slice(0, cap);

  const before = 2;
  let start = arrIdx - before;
  let end = start + cap;
  if (start < 0) {
    start = 0;
    end = cap;
  }
  if (end > sorted.length) {
    end = sorted.length;
    start = Math.max(0, end - cap);
  }
  return sorted.slice(start, end);
}

export const PPLAN_TIDE_WORD_ROWS = ['HW 1', 'LW 1', 'HW 2', 'LW 2', 'Range (m)'] as const;

export interface PplanTideGridCell {
  text: string;
  date: string;
  eventIndex: number | null;
  time: string;
  heightM: string;
}

export interface PplanTideDisplayGrid {
  dates: string[];
  shortDates: string[];
  rows: Array<{ label: string; cells: PplanTideGridCell[] }>;
}

function nthEvent(
  day: PplanTideDay,
  kind: 'HW' | 'LW',
  n: number,
): { ev: PplanTideEvent; index: number } | null {
  let seen = 0;
  for (let i = 0; i < day.events.length; i++) {
    const ev = day.events[i]!;
    if (ev.kind !== kind) continue;
    if (seen === n) return { ev, index: i };
    seen += 1;
  }
  return null;
}

function tideRangeM(day: PplanTideDay): string {
  const hw = day.events
    .filter((e) => e.kind === 'HW')
    .map((e) => Number(e.heightM))
    .filter((n) => Number.isFinite(n));
  const lw = day.events
    .filter((e) => e.kind === 'LW')
    .map((e) => Number(e.heightM))
    .filter((n) => Number.isFinite(n));
  if (!hw.length || !lw.length) return '-';
  return (Math.max(...hw) - Math.min(...lw)).toFixed(1);
}

function emptyTideCell(date: string): PplanTideGridCell {
  return { text: '-', date, eventIndex: null, time: '', heightM: '' };
}

/** Word / UI grid: dates as columns, rows HW1 / LW1 / HW2 / LW2 / Range. */
export function buildPplanTideDisplayGrid(days: PplanTideDay[]): PplanTideDisplayGrid {
  const dates = days.map((d) => d.date);
  const shortDates = days.map((d) => formatPplanTideShortDate(d.date));
  const rows = PPLAN_TIDE_WORD_ROWS.map((label) => {
    const cells = days.map((day) => {
      if (label === 'Range (m)') {
        return {
          text: tideRangeM(day),
          date: day.date,
          eventIndex: null,
          time: '',
          heightM: '',
        };
      }
      const kind = label.startsWith('HW') ? 'HW' : 'LW';
      const n = label.endsWith('2') ? 1 : 0;
      const hit = nthEvent(day, kind, n);
      if (!hit) return emptyTideCell(day.date);
      return {
        text: formatPplanTideEvent(hit.ev),
        date: day.date,
        eventIndex: hit.index,
        time: hit.ev.time,
        heightM: hit.ev.heightM,
      };
    });
    return { label, cells };
  });
  return { dates, shortDates, rows };
}

export function pplanTideWordCells(day: PplanTideDay): string[] {
  return buildPplanTideDisplayGrid([day]).rows.map((r) => r.cells[0]?.text ?? '-');
}

export function pplanTideSourceLabel(table: PplanTideTable): string {
  return [table.sourceHwLw, table.sourceHourly].filter(Boolean).join(' · ');
}
