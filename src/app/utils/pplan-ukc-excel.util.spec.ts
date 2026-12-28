import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { createEmptyAppData } from '../data/empty-app-data';
import { createEmptyCrewMember } from '../models/crew.models';
import { fillPplanUkcWorkbook } from './pplan-ukc-excel.util';

/** 1×1 PNG. */
const PNG_1X1 = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  ),
  (ch) => ch.charCodeAt(0),
);

function member(
  partial: Partial<ReturnType<typeof createEmptyCrewMember>> & { id: string },
) {
  return { ...createEmptyCrewMember(), ...partial };
}

describe('pplan-ukc-excel.util', () => {
  it('writes Home crew names and ranks, and places a stored signature', async () => {
    const template = readFileSync(
      resolve(process.cwd(), 'public/templates/pplan/2M-0103_UKC_Calculation.xlsx'),
    );
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(template as unknown as ExcelJS.Buffer);
    const before = (wb.getWorksheet('2M-0103') ?? wb.worksheets[0]!).getImages().length;
    const data = createEmptyAppData();
    data.crew = [
      member({
        id: '2o',
        familyName: 'MAKAR',
        givenNames: 'Maksym',
        rank: '2nd Off',
        onDepartureList: true,
      }),
      member({
        id: 'master',
        familyName: 'ZHYKHARIEV',
        givenNames: 'Dmytro',
        rank: 'Master',
        onDepartureList: true,
      }),
      member({
        id: 'co',
        familyName: 'LAURENTE',
        givenNames: 'Artemio',
        rank: 'Ch.Off',
        onDepartureList: true,
      }),
    ];

    fillPplanUkcWorkbook(wb, data, [{ key: 'prepared', png: PNG_1X1, heightMm: 7 }]);
    const ws = wb.getWorksheet('2M-0103') ?? wb.worksheets[0]!;
    expect(ws.getCell('E57').value).toBe('MAKAR Maksym');
    expect(ws.getCell('H57').value).toBe('2nd Mate');
    expect(ws.getCell('E61').value).toBe('ZHYKHARIEV Dmytro');
    expect(ws.getCell('H61').value).toBe('Master');
    expect(ws.getCell('E65').value).toBeNull();
    expect(ws.getCell('H65').value).toBe('3rd Mate');
    expect(ws.getCell('E68').value).toBe('LAURENTE Artemio');
    expect(ws.getCell('H68').value).toBe('Chief Mate');
    expect(ws.getImages().length).toBe(before + 1);
  });

  it('writes the UKC name and can sign UKC while the Voyage Plan line stays unsigned', async () => {
    const template = readFileSync(
      resolve(process.cwd(), 'public/templates/pplan/2M-0103_UKC_Calculation.xlsx'),
    );
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(template as unknown as ExcelJS.Buffer);
    const before = (wb.getWorksheet('2M-0103') ?? wb.worksheets[0]!).getImages().length;
    const data = createEmptyAppData();
    data.crew = [
      member({
        id: '2o',
        familyName: 'MAKAR',
        givenNames: 'Maksym',
        rank: '2nd Off',
        onDepartureList: true,
      }),
    ];
    data.pplanLibrary.draft.approvalSignatures.prepared = false;
    data.pplanLibrary.draft.ukcApprovalSignatures.prepared = true;

    fillPplanUkcWorkbook(wb, data, [{ key: 'prepared', png: PNG_1X1, heightMm: 7 }]);
    const ws = wb.getWorksheet('2M-0103') ?? wb.worksheets[0]!;
    expect(ws.getCell('E57').value).toBe('MAKAR Maksym');
    expect(ws.getImages().length).toBe(before + 1);

    data.pplanLibrary.draft.ukcApprovalSignatures.prepared = false;
    const unsigned = new ExcelJS.Workbook();
    await unsigned.xlsx.load(template as unknown as ExcelJS.Buffer);
    const unsignedBefore = (unsigned.getWorksheet('2M-0103') ?? unsigned.worksheets[0]!).getImages().length;
    fillPplanUkcWorkbook(unsigned, data, [{ key: 'prepared', png: PNG_1X1, heightMm: 7 }]);
    const unsignedWs = unsigned.getWorksheet('2M-0103') ?? unsigned.worksheets[0]!;
    expect(unsignedWs.getCell('E57').value).toBe('MAKAR Maksym');
    expect(unsignedWs.getImages().length).toBe(unsignedBefore);
  });

  it('writes ship length into LOA and LBP, and stern-to-mast into the highest-point cell', async () => {
    const template = readFileSync(
      resolve(process.cwd(), 'public/templates/pplan/2M-0103_UKC_Calculation.xlsx'),
    );
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(template as unknown as ExcelJS.Buffer);
    const data = createEmptyAppData();
    data.pplanLibrary.vessel.loaM = '170.15';
    data.pplanLibrary.vessel.breadthM = '25.19';
    data.pplanLibrary.vessel.lbpM = '160.70';
    data.pplanLibrary.vessel.aftDraftToHighestM = '13.65';
    data.pplanLibrary.draft.ukc.draftFwdM = '8.47';
    data.pplanLibrary.draft.ukc.draftAftM = '8.78';
    fillPplanUkcWorkbook(wb, data, []);
    const ws = wb.getWorksheet('2M-0103') ?? wb.worksheets[0]!;
    expect(ws.getCell('I7').value).toBe(170.15);
    expect(ws.getCell('A10').value).toBe(160.7);
    expect(ws.getCell('I10').value).toBe(13.65);
  });

  it('moves a UKC signature when the line offset is set', async () => {
    const template = readFileSync(
      resolve(process.cwd(), 'public/templates/pplan/2M-0103_UKC_Calculation.xlsx'),
    );
    const base = new ExcelJS.Workbook();
    await base.xlsx.load(template as unknown as ExcelJS.Buffer);
    const moved = new ExcelJS.Workbook();
    await moved.xlsx.load(template as unknown as ExcelJS.Buffer);
    const data = createEmptyAppData();
    data.crew = [
      member({
        id: '2o',
        familyName: 'MAKAR',
        givenNames: 'Maksym',
        rank: '2nd Off',
        onDepartureList: true,
      }),
    ];
    fillPplanUkcWorkbook(base, data, [{ key: 'prepared', png: PNG_1X1, heightMm: 7 }]);
    fillPplanUkcWorkbook(moved, data, [
      { key: 'prepared', png: PNG_1X1, heightMm: 7, offsetXMm: 4, offsetYMm: 3 },
    ]);
    const baseImage = (base.getWorksheet('2M-0103') ?? base.worksheets[0]!).getImages().at(-1)!;
    const movedImage = (moved.getWorksheet('2M-0103') ?? moved.worksheets[0]!).getImages().at(-1)!;
    expect(movedImage.range.tl.col).toBeGreaterThan(baseImage.range.tl.col);
    expect(movedImage.range.tl.row).toBeGreaterThan(baseImage.range.tl.row);
  });
});
