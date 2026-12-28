import type ExcelJS from 'exceljs';
import type { AppData } from '../models/crew.models';
import type {
  PplanApprovalSignatureKey,
  PplanUkcLeg,
  PplanUkcLegInputs,
} from '../models/pplan.models';
import { PPLAN_UKC_SHEET_NAME } from '../models/pplan.paths';
import { formatPplanUkcLatLon, pplanStaticDraftFromFa } from './pplan-ukc-format.util';
import { etaPlanArrivalLocal } from './eta-calculator.util';
import {
  formatPplanApprovalName,
  pplanApprovalCrewList,
  resolvePplanApprovalCrew,
} from './pplan-approval-crew.util';
import { pngPixelSize } from './pplan-signature-image.util';

const LEG_COL: Record<PplanUkcLeg, string> = {
  dep: 'H',
  sea: 'K',
  arr: 'N',
};

const VOYAGE_COL: Record<PplanUkcLeg, string> = {
  dep: 'E',
  sea: 'I',
  arr: 'M',
};

function setCell(ws: ExcelJS.Worksheet, address: string, value: string | number | Date | null): void {
  const cell = ws.getCell(address);
  if (value === null || value === '') {
    cell.value = null;
    return;
  }
  cell.value = value;
}

function setNum(ws: ExcelJS.Worksheet, address: string, raw: string): void {
  const t = String(raw ?? '').trim().replace(',', '.');
  if (!t) {
    setCell(ws, address, null);
    return;
  }
  if (/^n\/?a$/i.test(t)) {
    setCell(ws, address, 'n/a');
    return;
  }
  const n = Number(t);
  if (Number.isFinite(n)) setCell(ws, address, n);
  else setCell(ws, address, t);
}

function setDateDdMmYyyy(ws: ExcelJS.Worksheet, address: string, iso: string): void {
  const s = String(iso ?? '').trim();
  if (!s) {
    setCell(ws, address, null);
    return;
  }
  // Prefer ISO yyyy-mm-dd → Date with Excel display format.
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) {
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    const cell = ws.getCell(address);
    cell.value = d;
    cell.numFmt = 'dd.mm.yyyy';
    return;
  }
  setCell(ws, address, s);
}

function shipNameForUkc(name: string): string {
  const n = name.trim();
  if (!n) return '';
  if (/^m\s*\/?\s*v\b/i.test(n)) return n;
  return `mv ${n}`;
}

function resolveSpeedKn(data: AppData, leg: PplanUkcLegInputs): string {
  if (leg.maxTransitSpeedKn.trim()) return leg.maxTransitSpeedKn.trim();
  const row = data.shipSpeeds.find((r) => r.id === leg.speedOrderId);
  return row?.speedKn?.trim() || '';
}

function csvCoords(data: AppData, leg: PplanUkcLegInputs): { lat: string; lon: string } {
  const idx = Math.trunc(Number(leg.csvPointIndex));
  if (!Number.isFinite(idx) || idx < 1) return { lat: '', lon: '' };
  const pt = data.etaLibrary.importedRoute?.points?.find((p) => p.index === idx);
  if (!pt || pt.lat == null || pt.lon == null) return { lat: '', lon: '' };
  return formatPplanUkcLatLon({ lat: pt.lat, lon: pt.lon });
}

function fillLegInputs(
  ws: ExcelJS.Worksheet,
  data: AppData,
  leg: PplanUkcLeg,
  staticDraft: string,
): void {
  const col = LEG_COL[leg];
  const inputs = data.pplanLibrary.draft.ukc.legs[leg];
  setNum(ws, `${col}30`, resolveSpeedKn(data, inputs));
  setNum(ws, `${col}31`, staticDraft);
  setNum(ws, `${col}32`, inputs.listAllowanceM);
  const coords = csvCoords(data, inputs);
  setCell(ws, `${col}37`, coords.lat || null);
  setCell(ws, `${col}38`, coords.lon || null);
  setNum(ws, `${col}39`, inputs.chartDepthM);
  setNum(ws, `${col}40`, inputs.catzocAllowanceM);
  setNum(ws, `${col}41`, inputs.tideHeightM);
  setNum(ws, `${col}42`, inputs.seaStateAllowanceM);
  setNum(ws, `${col}43`, inputs.masterCorrectionM);
  setNum(ws, `${col}49`, inputs.overheadObstructionM);
  setNum(ws, `${col}53`, inputs.requiredUhcM);
}

/** Name, rank and signature block on the UKC form. */
const UKC_APPROVAL_LINES: Array<{
  key: PplanApprovalSignatureKey;
  nameCell: string;
  rankCell: string;
  rankText: string;
  /** 0-based Excel row of the name line. */
  row: number;
}> = [
  { key: 'prepared', nameCell: 'E57', rankCell: 'H57', rankText: '2nd Mate', row: 56 },
  { key: 'master', nameCell: 'E61', rankCell: 'H61', rankText: 'Master', row: 60 },
  { key: 'thirdOfficer', nameCell: 'E65', rankCell: 'H65', rankText: '3rd Mate', row: 64 },
  { key: 'chiefOfficer', nameCell: 'E68', rankCell: 'H68', rankText: 'Chief Mate', row: 67 },
];

export interface PplanUkcSignatureImage {
  key: PplanApprovalSignatureKey;
  png: Uint8Array;
  heightMm: number;
  offsetXMm?: number;
  offsetYMm?: number;
}

const UKC_SIGNATURE_COL = 9.15;
const UKC_SIGNATURE_ROW_NUDGE = 0.15;
const EMU_PER_MM = 36000;

/** ExcelJS default column width and row height, in the same units as Anchor offsets. */
function ukcAnchorSize(ws: ExcelJS.Worksheet, col: number, row: number): { col: number; row: number } {
  const column = ws.getColumn(Math.floor(col) + 1);
  const excelRow = ws.getRow(Math.floor(row) + 1);
  return {
    col:
      column?.isCustomWidth && column.width
        ? Math.floor(column.width * 10000)
        : 640000,
    row: excelRow?.height ? Math.floor(excelRow.height * 10000) : 180000,
  };
}

function ukcSignatureAnchor(
  ws: ExcelJS.Worksheet,
  row: number,
  offsetXMm: number,
  offsetYMm: number,
): { col: number; row: number } {
  const baseRow = row + UKC_SIGNATURE_ROW_NUDGE;
  const size = ukcAnchorSize(ws, UKC_SIGNATURE_COL, baseRow);
  return {
    col: UKC_SIGNATURE_COL + (offsetXMm * EMU_PER_MM) / size.col,
    row: baseRow + (offsetYMm * EMU_PER_MM) / size.row,
  };
}

function fillApprovalBlock(
  wb: ExcelJS.Workbook,
  ws: ExcelJS.Worksheet,
  data: AppData,
  signatures: readonly PplanUkcSignatureImage[],
): void {
  const crew = pplanApprovalCrewList(data);
  const flags = data.pplanLibrary.draft.ukcApprovalSignatures ?? data.pplanLibrary.draft.approvalSignatures;
  const ids = data.pplanLibrary.draft.approvalCrewIds;
  for (const line of UKC_APPROVAL_LINES) {
    setCell(ws, line.rankCell, line.rankText);
    const member = resolvePplanApprovalCrew(crew, line.key, ids);
    setCell(ws, line.nameCell, formatPplanApprovalName(member) || null);
    if (flags?.[line.key] === false) continue;
    const image = signatures.find((item) => item.key === line.key);
    const size = image ? pngPixelSize(image.png) : null;
    if (!image || !size) continue;
    let heightPx = Math.max(12, Math.round((image.heightMm * 96) / 25.4));
    let widthPx = Math.max(12, Math.round((heightPx * size.width) / size.height));
    const maxWidthPx = 480;
    if (widthPx > maxWidthPx) {
      heightPx = Math.max(12, Math.round((heightPx * maxWidthPx) / widthPx));
      widthPx = maxWidthPx;
    }
    const imageId = wb.addImage({
      buffer: image.png as unknown as ExcelJS.Buffer,
      extension: 'png',
    });
    ws.addImage(imageId, {
      tl: ukcSignatureAnchor(ws, line.row, image.offsetXMm ?? 0, image.offsetYMm ?? 0),
      ext: { width: widthPx, height: heightPx },
      editAs: 'oneCell',
    });
  }
}

/**
 * Fill unlocked input cells on sheet `2M-0103`. Leaves formulas locked.
 * Mutates the workbook in place.
 */
export function fillPplanUkcWorkbook(
  wb: ExcelJS.Workbook,
  data: AppData,
  signatures: readonly PplanUkcSignatureImage[] = [],
): void {
  const ws = wb.getWorksheet(PPLAN_UKC_SHEET_NAME) ?? wb.worksheets[0];
  if (!ws) throw new Error('UKC template sheet not found');

  const { ship } = data;
  const vessel = data.pplanLibrary.vessel;
  const ukc = data.pplanLibrary.draft.ukc;
  const eta = data.etaLibrary.draft;

  // Header
  setCell(ws, 'A7', shipNameForUkc(ship.name));
  setCell(ws, 'E7', ship.voyageNumber.trim() || null);
  setNum(ws, 'I7', vessel.loaM);
  setNum(ws, 'M7', vessel.breadthM);
  setNum(ws, 'A10', vessel.lbpM);
  setNum(ws, 'E10', ship.heightKeelToMastTop);
  setNum(ws, 'I10', vessel.aftDraftToHighestM);
  setNum(ws, 'M10', vessel.fwAllowanceMm);

  // Voyage block — ports/dates: Dep + Arr only (Sea hatched)
  setCell(ws, 'E15', ship.portOfCall.trim() || null);
  setCell(ws, 'M15', ship.nextPortOfCall.trim() || null);
  setDateDdMmYyyy(ws, 'E17', eta.departureDate || ship.dateOfDeparture || '');
  setDateDdMmYyyy(
    ws,
    'M17',
    etaPlanArrivalLocal(eta)?.dateIso || eta.arrivalDate || ship.dateOfArrival || '',
  );

  const fwd = ukc.draftFwdM;
  const aft = ukc.draftAftM;
  const disp = ukc.displacementT;
  for (const leg of ['dep', 'sea', 'arr'] as const) {
    const col = VOYAGE_COL[leg];
    setNum(ws, `${col}19`, fwd);
    setNum(ws, `${col}21`, aft);
    setNum(ws, `${col}23`, disp);
  }
  setNum(ws, 'E25', ukc.densityDep);
  setNum(ws, 'I25', ukc.densitySea);
  setNum(ws, 'M25', ukc.densityArr);

  const staticDraft = pplanStaticDraftFromFa(fwd, aft);
  fillLegInputs(ws, data, 'dep', staticDraft);
  fillLegInputs(ws, data, 'sea', staticDraft);
  fillLegInputs(ws, data, 'arr', staticDraft);

  fillApprovalBlock(wb, ws, data, signatures);
}

export function pplanUkcFileName(data: AppData): string {
  const voy = (data.ship.voyageNumber || 'voyage').trim().replace(/[\\/:*?"<>|]+/g, '_');
  const from = (data.ship.portOfCall || 'from').trim().replace(/[\\/:*?"<>|]+/g, '_');
  const to = (data.ship.nextPortOfCall || 'to').trim().replace(/[\\/:*?"<>|]+/g, '_');
  return `2M-0103_UKC_${voy}_${from}-${to}.xlsx`;
}
