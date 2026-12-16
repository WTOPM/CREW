import { describe, expect, it } from 'vitest';
import type { DgPdfTextItem } from './dg-pdf-text.util';
import {
  isUnifeederDagosPositionsPdf,
  parseUnifeederDagosLines,
  parseUnifeederDagosPositions,
  splitDagosEms,
} from './dg-unifeeder-dagos-pdf.util';

function item(str: string, x: number, y: number, page: number): DgPdfTextItem {
  return { str, x, y, page };
}

/** Minimal recreation of IMDG list.pdf (MACS3 Dagos on Board). */
function dagosFixture(): DgPdfTextItem[] {
  return [
    item('seacos MACS3 by Navis v. NET 1.1', 42.5, 40.2, 1),
    item('Dagos on Board (IMDG-Code Amendment 42) - Dangerous goods, All items', 42.5, 78.8, 1),
    item('Pos.', 43.7, 89.9, 1),
    item('Serial Number', 77.2, 89.9, 1),
    item('POL', 142.8, 89.9, 1),
    item('POD', 175.6, 89.9, 1),
    item('UN', 208.4, 89.9, 1),
    // Row 1
    item('071082', 43.7, 97.8, 1),
    item('BGBU4706312', 77.2, 97.8, 1),
    item('DEEGH', 142.8, 97.8, 1),
    item('FIHEL', 175.6, 97.8, 1),
    item('1593', 208.4, 97.8, 1),
    item('DICHLOROMETHANE', 235.7, 97.8, 1),
    // Row 2 + wrapped shipping name (must not create a fake row)
    item('090284', 43.7, 105.7, 1),
    item('MRKU9861852', 77.2, 105.7, 1),
    item('DENTB', 142.8, 105.7, 1),
    item('FIHEL', 175.6, 105.7, 1),
    item('3480', 208.4, 105.7, 1),
    item('LITHIUM ION BATTERIES (including lithium ion', 235.7, 105.7, 1),
    item('polymer batteries)', 235.7, 111.3, 1),
    // Page 2 overwrites BGBU position (multi-page final wins)
    item('Dagos on Board (IMDG-Code Amendment 42) - Dangerous goods, All items', 42.5, 78.8, 2),
    item('Pos.', 43.7, 89.9, 2),
    item('Serial Number', 77.2, 89.9, 2),
    item('071099', 43.7, 97.8, 2),
    item('BGBU4706312', 77.2, 97.8, 2),
    item('110404', 43.7, 105.7, 2),
    item('HASU1202445', 77.2, 105.7, 2),
  ];
}

describe('dg-unifeeder-dagos-pdf', () => {
  it('detects Dagos on Board and rejects cargo manifests', () => {
    expect(isUnifeederDagosPositionsPdf(dagosFixture())).toBe(true);
    expect(
      isUnifeederDagosPositionsPdf([
        item('Dangerous Cargo Manifest', 40, 40, 1),
        item('Dagos on Board', 40, 60, 1),
        item('Pos.', 40, 80, 1),
        item('Serial Number', 80, 80, 1),
      ]),
    ).toBe(false);
  });

  it('parses Pos + Serial Number and lets later pages overwrite', () => {
    const rows = parseUnifeederDagosPositions(dagosFixture());
    expect(rows).toEqual([
      { containerNo: 'BGBU4706312', position: '071099' },
      { containerNo: 'HASU1202445', position: '110404' },
      { containerNo: 'MRKU9861852', position: '090284' },
    ]);
  });

  it('parses Net W. column and skips ghost rows without Serial Number', () => {
    const items: DgPdfTextItem[] = [
      item('Dagos on Board (IMDG-Code Amendment 42) - Dangerous goods, All items', 42.5, 78.8, 1),
      item('Pos.', 43.7, 89.9, 1),
      item('Serial Number', 77.2, 89.9, 1),
      item('Net W. LQ', 496, 89.9, 1),
      item('030184', 43.7, 97.8, 1),
      item('NYKU9888653', 77.2, 97.8, 1),
      item('3267', 209, 97.8, 1),
      item('18000.0', 510, 97.8, 1),
      // Ghost Pos/UN without serial (discharged leftover) — ignored
      item('130382', 43.7, 113.6, 1),
      item('3082', 209, 113.6, 1),
      item('16680.0', 510, 113.6, 1),
      item('220182', 43.7, 137.4, 1),
      item('HLBU1607884', 77.2, 137.4, 1),
      item('3166', 209, 137.4, 1),
      item('2010.0', 510, 137.4, 1),
      item('HLBU1607884', 77.2, 145.3, 1),
      item('3166', 209, 145.3, 1),
      item('1971.0', 510, 145.3, 1),
    ];
    expect(parseUnifeederDagosLines(items)).toEqual([
      expect.objectContaining({
        containerNo: 'NYKU9888653',
        position: '030184',
        unNo: '3267',
        netWeightKg: '18000',
      }),
      expect.objectContaining({
        containerNo: 'HLBU1607884',
        position: '220182',
        unNo: '3166',
        netWeightKg: '2010',
      }),
      expect.objectContaining({
        containerNo: 'HLBU1607884',
        position: '220182',
        unNo: '3166',
        netWeightKg: '1971',
      }),
    ]);
  });

  it('parses Serial Number column when MACS3 places it near x71', () => {
    // Real “Dagos positions.pdf” layout: Serial header/value at x≈71.3 (was missed when col started at 72).
    const items: DgPdfTextItem[] = [
      item('Dagos on Board (IMDG-Code Amendment 42) - Dangerous goods, All items', 42.5, 78.8, 1),
      item('Pos.', 43.7, 89.9, 1),
      item('Serial Number', 71.3, 89.9, 1),
      item('030182', 43.7, 98, 1),
      item('TRHU1197969', 71.3, 98, 1),
      item('030184', 43.7, 106, 1),
      item('SDDU2029252', 71.3, 106, 1),
      // Continuation line without Pos — must not invent a row
      item('CBHU4315076', 71.3, 122, 1),
    ];
    expect(isUnifeederDagosPositionsPdf(items)).toBe(true);
    expect(parseUnifeederDagosPositions(items)).toEqual([
      { containerNo: 'SDDU2029252', position: '030184' },
      { containerNo: 'TRHU1197969', position: '030182' },
    ]);
  });

  it('parses rich cargo columns and joins wrapped proper shipping name', () => {
    const lines = parseUnifeederDagosLines(dagosFixture());
    const bgbu = lines.find((l) => l.containerNo === 'BGBU4706312' && l.position === '071082');
    expect(bgbu).toMatchObject({
      loadPort: 'DEEGH',
      dischargePort: 'FIHEL',
      unNo: '1593',
      goodsDescription: 'DICHLOROMETHANE',
    });
    const mrku = lines.find((l) => l.containerNo === 'MRKU9861852');
    expect(mrku).toMatchObject({
      loadPort: 'DENTB',
      dischargePort: 'FIHEL',
      unNo: '3480',
      goodsDescription: 'LITHIUM ION BATTERIES (including lithium ion polymer batteries)',
    });
  });

  it('parses class / PG / flash / MP / EmS from a full landscape row', () => {
    const items: DgPdfTextItem[] = [
      item('Dagos on Board (IMDG-Code Amendment 42) - Dangerous goods, All items', 42.5, 78.8, 1),
      item('Pos.', 44, 89.9, 1),
      item('Serial Number', 77, 89.9, 1),
      item('020484', 44, 100, 1),
      item('SEKU9191004', 77, 100, 1),
      item('FIHEL', 143, 100, 1),
      item('DEEGB', 176, 100, 1),
      item('1170', 209, 100, 1),
      item('ETHANOL', 236, 100, 1),
      item('3', 356, 100, 1),
      item('II', 445, 100, 1),
      item('+23°C', 540, 100, 1),
      item('no', 596, 100, 1),
      item('F-E,S-D', 623, 100, 1),
      item('020184', 44, 120, 1),
      item('EURU0172036', 77, 120, 1),
      item('DENTB', 143, 120, 1),
      item('LVBCR', 176, 120, 1),
      item('1381', 209, 120, 1),
      item('PHOSPHORUS, WHITE, DRY', 236, 120, 1),
      item('4.2', 356, 120, 1),
      item('6.1', 392, 120, 1),
      item('I', 445, 120, 1),
      item('yes', 596, 120, 1),
      item('(F-A),S-J', 623, 120, 1),
    ];
    const lines = parseUnifeederDagosLines(items);
    expect(lines[0]).toMatchObject({
      containerNo: 'SEKU9191004',
      position: '020484',
      loadPort: 'FIHEL',
      dischargePort: 'DEEGB',
      unNo: '1170',
      goodsDescription: 'ETHANOL',
      dgClass: '3',
      packingGroup: 'II',
      flashPoint: '+23°C',
      marinePollutant: '',
      fire: 'F-E',
      spillage: 'S-D',
    });
    expect(lines[1]).toMatchObject({
      containerNo: 'EURU0172036',
      dgClass: '4.2',
      subRisk: '6.1',
      packingGroup: 'I',
      marinePollutant: 'MP',
      fire: 'F-A',
      spillage: 'S-J',
    });
  });

  it('splitDagosEms normalizes fire/spillage tokens', () => {
    expect(splitDagosEms('F-E,S-D')).toEqual({ fire: 'F-E', spillage: 'S-D' });
    expect(splitDagosEms('(F-A),S-J')).toEqual({ fire: 'F-A', spillage: 'S-J' });
    expect(splitDagosEms('-')).toEqual({ fire: '', spillage: '' });
  });
});
