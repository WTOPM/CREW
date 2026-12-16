import type { DgPdfTextItem } from './dg-pdf-text.util';
import { normalizeMfagEmsCode } from './dg-mfag-schedule.util';

/** One cargo line from MACS3 “Dagos on Board” (position + cargo columns). */
export interface UnifeederDagosLineRow {
  containerNo: string;
  position: string;
  /** POL code as printed (e.g. FIHEL / DEEGH). */
  loadPort: string;
  /** POD code as printed. */
  dischargePort: string;
  unNo: string;
  goodsDescription: string;
  dgClass: string;
  subRisk: string;
  packingGroup: string;
  /** Net weight kg from the “Net W.” column when present. */
  netWeightKg: string;
  flashPoint: string;
  /** Inventory flag: `MP` or empty. */
  marinePollutant: string;
  fire: string;
  spillage: string;
}

/** Unique container → final bay position (last page wins). */
export interface UnifeederDagosPositionRow {
  containerNo: string;
  position: string;
}

const CONTAINER_RE = /^[A-Z]{4}\d{7}$/;
const POSITION_RE = /^\d{6}$/;
const UN_RE = /^\d{4}$/;
/** Net weights are decimals like 18000.0 / 15713.5 — not UN (4) or Pos (6). */
const NET_RE = /^\d+\.\d+$/;
/** Primary class cell: 3, 9, 2.2, 4.2, 1.1D. */
const CLASS_RE = /^\d+(\.\d+)?[A-Z]?$/i;
const PORT_CODE_RE = /^[A-Z]{2}[A-Z0-9]{2,5}$/i;
const PG_RE = /^(I{1,3}|IV|-)$/i;
const FLASH_RE = /^[+\-]?\d+(\.\d+)?\s*°?\s*C$/i;
const MP_RE = /^(yes|no|y|n|mp)$/i;
const EMS_TOKEN_RE = /^[FS]-?[A-Z]$/i;

/** Landscape MACS3 table columns (x ranges, pt) — real mx-rpm / IMDG list layout. */
const POS_COL: readonly [number, number] = [25, 65];
const SERIAL_COL: readonly [number, number] = [65, 140];
const POL_COL: readonly [number, number] = [140, 165];
const POD_COL: readonly [number, number] = [165, 200];
const UN_COL: readonly [number, number] = [200, 230];
const NAME_COL: readonly [number, number] = [230, 350];
const CLASS_COL: readonly [number, number] = [350, 385];
const SUB_RISK_COL: readonly [number, number] = [385, 430];
const PG_COL: readonly [number, number] = [430, 490];
const NET_COL: readonly [number, number] = [490, 535];
const FLASH_COL: readonly [number, number] = [535, 590];
const MP_COL: readonly [number, number] = [590, 618];
const EMS_COL: readonly [number, number] = [618, 720];

function normalizeContainerNo(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '').replace(/-/g, '');
}

function normalizeNetWeightKg(raw: string): string {
  const n = Number.parseFloat(raw.trim().replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) return '';
  // Keep one decimal when PDF has it; strip trailing .0 for whole kg.
  const rounded = Math.round(n * 1000) / 1000;
  return String(rounded);
}

function normalizePackingGroup(raw: string): string {
  const v = raw.trim().toUpperCase();
  if (!v || v === '-') return '';
  return v;
}

function normalizeMarinePollutant(raw: string): string {
  const v = raw.trim().toUpperCase();
  if (!v || v === 'NO' || v === 'N') return '';
  if (v === 'YES' || v === 'Y' || v === 'MP') return 'MP';
  return '';
}

function normalizeFlashPoint(raw: string): string {
  return raw.trim().replace(/\s+/g, '');
}

/** Split EmS cell `F-E,S-D` / `(F-A),S-J` into fire + spillage codes. */
export function splitDagosEms(raw: string): { fire: string; spillage: string } {
  const cleaned = raw
    .trim()
    .replace(/[()]/g, '')
    .replace(/\s+/g, '')
    .replace(/[;|/]+/g, ',');
  if (!cleaned || cleaned === '-') return { fire: '', spillage: '' };
  const parts = cleaned
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  let fire = '';
  let spillage = '';
  for (const part of parts) {
    const code = normalizeMfagEmsCode(part);
    if (!code) continue;
    if (code.startsWith('F-') && !fire) fire = code;
    else if (code.startsWith('S-') && !spillage) spillage = code;
  }
  return { fire, spillage };
}

function inCol(x: number, range: readonly [number, number]): boolean {
  return x >= range[0] && x <= range[1];
}

function groupRowItems(
  items: readonly DgPdfTextItem[],
  yTol = 3,
): { y: number; items: DgPdfTextItem[] }[] {
  const groups: { y: number; items: DgPdfTextItem[] }[] = [];
  for (const it of items) {
    const group = groups.find((g) => Math.abs(g.y - it.y) <= yTol);
    if (group) {
      group.items.push(it);
    } else {
      groups.push({ y: it.y, items: [it] });
    }
  }
  groups.sort((a, b) => a.y - b.y);
  return groups;
}

function pickInCol(
  items: readonly DgPdfTextItem[],
  col: readonly [number, number],
  pred: (value: string) => boolean,
): string {
  for (const it of items) {
    if (!inCol(it.x, col)) continue;
    const value = it.str.trim();
    if (pred(value)) return value;
  }
  return '';
}

function pickAllInCol(
  items: readonly DgPdfTextItem[],
  col: readonly [number, number],
  pred: (value: string) => boolean,
): string[] {
  const out: string[] = [];
  for (const it of [...items].sort((a, b) => a.x - b.x)) {
    if (!inCol(it.x, col)) continue;
    const value = it.str.trim();
    if (pred(value)) out.push(value);
  }
  return out;
}

function pickNameInCol(items: readonly DgPdfTextItem[]): string {
  return pickAllInCol(items, NAME_COL, (value) => {
    if (!value) return false;
    if (POSITION_RE.test(value) || UN_RE.test(value) || CONTAINER_RE.test(normalizeContainerNo(value))) {
      return false;
    }
    if (PORT_CODE_RE.test(value) && value.length <= 5) return false;
    return true;
  }).join(' ');
}

function emptyLineFields(): Omit<UnifeederDagosLineRow, 'containerNo' | 'position'> {
  return {
    loadPort: '',
    dischargePort: '',
    unNo: '',
    goodsDescription: '',
    dgClass: '',
    subRisk: '',
    packingGroup: '',
    netWeightKg: '',
    flashPoint: '',
    marinePollutant: '',
    fire: '',
    spillage: '',
  };
}

function extractPageLines(pageItems: readonly DgPdfTextItem[]): UnifeederDagosLineRow[] {
  const rows: UnifeederDagosLineRow[] = [];
  let lastPosition = '';

  for (const group of groupRowItems(pageItems)) {
    const position = pickInCol(group.items, POS_COL, (value) => POSITION_RE.test(value));
    const serialRaw = pickInCol(group.items, SERIAL_COL, (value) =>
      CONTAINER_RE.test(normalizeContainerNo(value)),
    );
    const unNo = pickInCol(group.items, UN_COL, (value) => UN_RE.test(value));
    const netRaw = pickInCol(group.items, NET_COL, (value) => NET_RE.test(value));
    const name = pickNameInCol(group.items);

    if (position) lastPosition = position;

    // Name wrap / ghost continuation without Serial — append to previous description.
    if (!serialRaw) {
      if (name && rows.length && !position && !unNo && !netRaw) {
        const prev = rows[rows.length - 1]!;
        prev.goodsDescription = [prev.goodsDescription, name].filter(Boolean).join(' ').trim();
      }
      continue;
    }

    // Continuation lines omit Pos but still have UN / Net W.
    // A lone serial without Pos/UN/net/name is not a row (see CBHU fixture).
    if (!position && !unNo && !netRaw && !name) continue;

    const resolvedPos = position || lastPosition;
    if (!resolvedPos) continue;

    const loadPort = pickInCol(group.items, POL_COL, (value) => PORT_CODE_RE.test(value)).toUpperCase();
    const dischargePort = pickInCol(group.items, POD_COL, (value) =>
      PORT_CODE_RE.test(value),
    ).toUpperCase();
    const dgClass = pickInCol(group.items, CLASS_COL, (value) => CLASS_RE.test(value));
    const subRisk = pickInCol(group.items, SUB_RISK_COL, (value) => CLASS_RE.test(value));
    const packingGroup = normalizePackingGroup(
      pickInCol(group.items, PG_COL, (value) => PG_RE.test(value)),
    );
    const flashPoint = normalizeFlashPoint(
      pickInCol(group.items, FLASH_COL, (value) => FLASH_RE.test(value)),
    );
    const marinePollutant = normalizeMarinePollutant(
      pickInCol(group.items, MP_COL, (value) => MP_RE.test(value)),
    );
    const emsRaw = pickInCol(
      group.items,
      EMS_COL,
      (value) => /[FS]/i.test(value) && (EMS_TOKEN_RE.test(value.replace(/[(),]/g, '')) || value.includes(',')),
    );
    const { fire, spillage } = splitDagosEms(emsRaw);

    rows.push({
      ...emptyLineFields(),
      containerNo: normalizeContainerNo(serialRaw),
      position: resolvedPos,
      loadPort,
      dischargePort,
      unNo,
      goodsDescription: name.trim(),
      dgClass,
      subRisk,
      packingGroup,
      netWeightKg: netRaw ? normalizeNetWeightKg(netRaw) : '',
      flashPoint,
      marinePollutant,
      fire,
      spillage,
    });
  }
  return rows;
}

/**
 * MACS3 “Dagos on Board (IMDG-Code …)” list — final container positions.
 * Distinct from DP WORLD Dangerous Cargo Manifest and from CMA prestow.
 */
export function isUnifeederDagosPositionsPdf(items: readonly DgPdfTextItem[]): boolean {
  const joined = items.map((it) => it.str).join(' ');
  if (/Dangerous Cargo Manifest/i.test(joined)) return false;
  if (!/Dagos on Board/i.test(joined)) return false;
  return /\bPos\.?\b/i.test(joined) && /Serial Number/i.test(joined);
}

/**
 * All Dagos cargo lines (container may repeat). Later pages append after earlier ones;
 * position for a container is still “last seen Pos” when a continuation omits Pos.
 */
export function parseUnifeederDagosLines(items: readonly DgPdfTextItem[]): UnifeederDagosLineRow[] {
  const pages = [...new Set(items.map((it) => it.page))].sort((a, b) => a - b);
  const out: UnifeederDagosLineRow[] = [];
  for (const page of pages) {
    out.push(...extractPageLines(items.filter((it) => it.page === page)));
  }
  return out;
}

/**
 * Parse Pos. + Serial Number across every page.
 * Later pages overwrite earlier ones for the same container (final list wins).
 */
export function parseUnifeederDagosPositions(
  items: readonly DgPdfTextItem[],
): UnifeederDagosPositionRow[] {
  const byContainer = new Map<string, string>();
  for (const row of parseUnifeederDagosLines(items)) {
    byContainer.set(row.containerNo, row.position);
  }

  return [...byContainer.entries()]
    .map(([containerNo, position]) => ({ containerNo, position }))
    .sort((a, b) => a.containerNo.localeCompare(b.containerNo));
}
