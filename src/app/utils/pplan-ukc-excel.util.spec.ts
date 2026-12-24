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
});
