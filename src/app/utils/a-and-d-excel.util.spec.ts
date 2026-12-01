import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import {
  AD_FIRST_TERMINAL_COL,
  AD_TUG_EXCEL_ROWS,
  createAdAction,
  createEmptyAdDraft,
  isAdTugAction,
} from '../models/a-and-d.models';
import { parseAdLocalDateTime, parseAdReportFromXlsxBytes } from './a-and-d-excel.util';

describe('parseAdLocalDateTime', () => {
  it('keeps typed wall-clock time in UTC components (no local TZ shift)', () => {
    const d = parseAdLocalDateTime('2026-11-01T14:30');
    expect(d).not.toBeNull();
    expect(d!.getUTCFullYear()).toBe(2026);
    expect(d!.getUTCMonth()).toBe(10);
    expect(d!.getUTCDate()).toBe(1);
    expect(d!.getUTCHours()).toBe(14);
    expect(d!.getUTCMinutes()).toBe(30);
  });

  it('returns null for empty / invalid', () => {
    expect(parseAdLocalDateTime('')).toBeNull();
    expect(parseAdLocalDateTime('not-a-date')).toBeNull();
  });
});

describe('createEmptyAdDraft + Excel parse contract', () => {
  it('allows starting parse with zero terminals (no phantom blank card)', () => {
    const draft = createEmptyAdDraft({
      vessel: 'TEST',
      portCallId: '1',
      portCode: 'DEBRV',
      terminals: [],
    });
    expect(draft.terminals).toEqual([]);
    // Parser pushes real columns onto this array; empty → seed one blank only at end.
  });
});

async function workbookBytes(build: (ws: ExcelJS.Worksheet) => void): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('A&D report NEW');
  build(ws);
  const buf = await wb.xlsx.writeBuffer();
  return new Uint8Array(buf);
}

describe('parseAdReportFromXlsxBytes terminals', () => {
  it('stops before leftover template Terminal N placeholders', async () => {
    const bytes = await workbookBytes((ws) => {
      ws.getCell(2, 4).value = 'SHIP';
      ws.getCell(6, AD_FIRST_TERMINAL_COL).value = 'EGB';
      ws.getCell(6, AD_FIRST_TERMINAL_COL + 1).value = 'NTB';
      ws.getCell(6, AD_FIRST_TERMINAL_COL + 2).value = 'Terminal 6';
      ws.getCell(6, AD_FIRST_TERMINAL_COL + 3).value = 'Terminal 7';
    });
    const draft = await parseAdReportFromXlsxBytes(bytes);
    expect(draft.terminals.map((t) => t.code)).toEqual(['EGB', 'NTB']);
  });

  it('recovers tug qty when Excel stored 1 under a date number format', async () => {
    const qtyRow = AD_TUG_EXCEL_ROWS.tug_mooring.qty;
    const bytes = await workbookBytes((ws) => {
      ws.getCell(6, AD_FIRST_TERMINAL_COL).value = 'EGB';
      const cell = ws.getCell(qtyRow, AD_FIRST_TERMINAL_COL);
      // Serial 1 with a date format → ExcelJS yields a Date on read.
      cell.value = 1;
      cell.numFmt = 'm/d/yy "h":mm';
    });
    const draft = await parseAdReportFromXlsxBytes(bytes);
    expect(draft.terminals).toHaveLength(1);
    const tug = draft.terminals[0]!.actions.find((a) => a.kind === 'tug_mooring');
    expect(tug && isAdTugAction(tug)).toBe(true);
    if (tug && isAdTugAction(tug)) expect(tug.quantity).toBe(1);
  });

  it('keeps draft metres to one decimal (tenths), not integer-rounded', async () => {
    const bytes = await workbookBytes((ws) => {
      ws.getCell(6, AD_FIRST_TERMINAL_COL).value = 'EGB';
      const arr = ws.getCell(66, AD_FIRST_TERMINAL_COL);
      arr.value = 12.3;
      arr.numFmt = '0'; // old buggy integer format must not drop tenths on read
      const dep = ws.getCell(67, AD_FIRST_TERMINAL_COL);
      dep.value = 11.7;
      dep.numFmt = '0.0';
    });
    const draft = await parseAdReportFromXlsxBytes(bytes);
    expect(draft.terminals).toHaveLength(1);
    expect(draft.terminals[0]!.remarks.draftArrival).toBe('12.3');
    expect(draft.terminals[0]!.remarks.draftDeparture).toBe('11.7');
  });
});

describe('createAdAction tug qty', () => {
  it('defaults quantity to 1', () => {
    const a = createAdAction('tug_mooring');
    expect(isAdTugAction(a)).toBe(true);
    if (isAdTugAction(a)) expect(a.quantity).toBe(1);
  });
});
