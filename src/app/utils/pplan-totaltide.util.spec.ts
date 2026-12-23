import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildPplanTideDisplayGrid,
  mergePplanTideTables,
  parseTotalTideItems,
  pplanTideHeightAt,
  pplanTideStationMatchesPort,
  selectPplanTideDaysForWord,
  type TotalTideTextItem,
} from './pplan-totaltide.util';

async function itemsFromPdf(path: string): Promise<TotalTideTextItem[]> {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const data = new Uint8Array(readFileSync(path));
  const doc = await getDocument({ data, useSystemFonts: true }).promise;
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
}

const TABLE1 = 'C:/Users/wtopm/Downloads/ADMIRALTY TotalTide Table1.pdf';
const TABLE2 = 'C:/Users/wtopm/Downloads/ADMIRALTY TotalTide Table2.pdf';

describe('pplan-totaltide.util', () => {
  it('matches Hamburg station to port name', () => {
    expect(pplanTideStationMatchesPort('1445 Hamburg, Harburg Schleuse', 'Hamburg')).toBe(true);
    expect(pplanTideStationMatchesPort('1445 Hamburg, Harburg Schleuse', 'Helsinki')).toBe(false);
  });

  it('builds Word/UI grid with dates as columns and HW/LW rows', () => {
    const grid = buildPplanTideDisplayGrid([
      {
        date: '21.12.2026',
        events: [
          { kind: 'HW', time: '00:51', heightM: '4.0' },
          { kind: 'LW', time: '08:10', heightM: '0.5' },
          { kind: 'HW', time: '13:23', heightM: '4.2' },
          { kind: 'LW', time: '20:55', heightM: '0.4' },
        ],
      },
      {
        date: '25.12.2026',
        events: [
          { kind: 'HW', time: '04:57', heightM: '4.3' },
          { kind: 'LW', time: '12:33', heightM: '0.0' },
          { kind: 'HW', time: '17:44', heightM: '4.1' },
        ],
      },
    ]);
    expect(grid.shortDates).toEqual(['21.12', '25.12']);
    expect(grid.rows.map((r) => r.label)).toEqual([
      'HW 1',
      'LW 1',
      'HW 2',
      'LW 2',
      'Range (m)',
    ]);
    expect(grid.rows[0]?.cells[0]?.text).toBe('00:51 / 4.0');
    expect(grid.rows[1]?.cells[0]?.text).toBe('08:10 / 0.5');
    expect(grid.rows[3]?.cells[1]?.text).toBe('-');
    expect(grid.rows[4]?.cells[0]?.text).toBe('3.8');
  });

  it('selects 5 dropped days around arrival with margin before and after', () => {
    const days = [
      '21.12.2026',
      '22.12.2026',
      '23.12.2026',
      '24.12.2026',
      '25.12.2026',
      '26.12.2026',
      '27.12.2026',
    ].map((date) => ({ date, events: [] }));
    expect(selectPplanTideDaysForWord(days, '2026-12-22').map((d) => d.date)).toEqual([
      '21.12.2026',
      '22.12.2026',
      '23.12.2026',
      '24.12.2026',
      '25.12.2026',
    ]);
    expect(selectPplanTideDaysForWord(days, '2026-12-24').map((d) => d.date)).toEqual([
      '22.12.2026',
      '23.12.2026',
      '24.12.2026',
      '25.12.2026',
      '26.12.2026',
    ]);
    expect(selectPplanTideDaysForWord(days, '2026-12-27').map((d) => d.date)).toEqual([
      '23.12.2026',
      '24.12.2026',
      '25.12.2026',
      '26.12.2026',
      '27.12.2026',
    ]);
  });

  it.skipIf(!existsSync(TABLE1))('parses TotalTide Table1 HW/LW for Hamburg', async () => {
    const parsed = parseTotalTideItems(await itemsFromPdf(TABLE1), 'Table1.pdf');
    expect(parsed?.kind).toBe('hwlw');
    expect(parsed?.table.station).toContain('Hamburg');
    expect(parsed?.table.days).toHaveLength(7);
    const d21 = parsed!.table.days.find((d) => d.date === '21.12.2026');
    expect(d21?.events.map((e) => `${e.kind} ${e.time} ${e.heightM}`)).toEqual([
      'HW 00:51 4.0',
      'LW 08:10 0.5',
      'HW 13:23 4.2',
      'LW 20:55 0.4',
    ]);
    const d25 = parsed!.table.days.find((d) => d.date === '25.12.2026');
    expect(d25?.events).toHaveLength(3);
  });

  it.skipIf(!existsSync(TABLE2))('parses TotalTide Table2 hourly heights', async () => {
    const parsed = parseTotalTideItems(await itemsFromPdf(TABLE2), 'Table2.pdf');
    expect(parsed?.kind).toBe('hourly');
    expect(parsed?.table.station).toContain('Hamburg');
    const noon = parsed!.table.hourly.find((p) => p.date === '21.12.2026' && p.time === '12:00');
    expect(noon?.heightM).toBe('3.7');
    expect(pplanTideHeightAt(parsed!.table, '2026-12-21', '12:00')).toBe('3.7');
    expect(pplanTideHeightAt(parsed!.table, '2026-12-21', '12:30')).toBe('4.0');
    expect(parsed!.table.days.length).toBeGreaterThanOrEqual(7);
  });

  it.skipIf(!existsSync(TABLE1) || !existsSync(TABLE2))(
    'keeps Table1 HW/LW when hourly table is merged after',
    async () => {
      const hw = parseTotalTideItems(await itemsFromPdf(TABLE1), 'Table1.pdf')!;
      const hr = parseTotalTideItems(await itemsFromPdf(TABLE2), 'Table2.pdf')!;
      const merged = mergePplanTideTables(
        mergePplanTideTables(hw.table, hw.table, 'hwlw'),
        hr.table,
        'hourly',
      );
      expect(merged.sourceHwLw).toBe('Table1.pdf');
      expect(merged.sourceHourly).toBe('Table2.pdf');
      expect(merged.days[0]?.events[0]?.time).toBe('00:51');
      expect(merged.hourly.length).toBeGreaterThan(20);
      const wordDays = selectPplanTideDaysForWord(merged.days, '2026-12-24');
      expect(wordDays).toHaveLength(5);
      expect(wordDays.map((d) => d.date)).toEqual([
        '22.12.2026',
        '23.12.2026',
        '24.12.2026',
        '25.12.2026',
        '26.12.2026',
      ]);
    },
  );

  it.skipIf(!existsSync(TABLE1))('builds Word grid with dates as columns', async () => {
    const parsed = parseTotalTideItems(await itemsFromPdf(TABLE1), 'Table1.pdf')!;
    const { buildPplanTideDisplayGrid } = await import('./pplan-totaltide.util');
    const grid = buildPplanTideDisplayGrid(parsed.table.days.slice(0, 5));
    expect(grid.shortDates[0]).toBe('21.12');
    expect(grid.rows.map((r) => r.label)).toEqual([
      'HW 1',
      'LW 1',
      'HW 2',
      'LW 2',
      'Range (m)',
    ]);
    expect(grid.rows[0]?.cells[0]?.text).toBe('00:51 / 4.0');
    expect(grid.rows[1]?.cells[0]?.text).toBe('08:10 / 0.5');
    expect(grid.rows[3]?.cells[4]?.text).toBe('-');
    expect(grid.rows[4]?.cells[0]?.text).toBe('3.8');
  });
});
