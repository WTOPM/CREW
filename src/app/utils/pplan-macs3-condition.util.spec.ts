import { describe, expect, it } from 'vitest';
import {
  macs3ConditionHasUsefulFields,
  parseMacs3ConditionSummaryItems,
  parseMacs3ConditionSummaryText,
} from './pplan-macs3-condition.util';

/** Space-joined text shaped like pdf.js output from sample 20261211 DEBRV.pdf. */
const SAMPLE_TEXT = `
Condition Summary  Vessel name: Judith   Voyage No:146 Current POL: DEEGB   .   .   . Next POD: LVBCT
Density of Seawater:   1.0080 t/m3 .   .   . .   . .   .   . FRESH WATER   68 t .   .   .
HEAVY FUEL O.   420 t .   Draught Fore (P)   7.84 m LUBRIC.OIL   49 t .   Draught Mid (P)   8.01 m
MAR.DIESEL O.   45 t .   Draught Aft (P)   8.18 m OTHER TANKS   52 t .   Trim   -0.34 m
SLUDGE TANKS   6 t .   GM' (corrected)   1.69 m BALLAST WATER   3816 t .   GM Limit   0.55 m
Container   9592 t .   Deadweight   14336 t .   1140 TEU .   Light Ship   7245 t
No. of Containers   701 .   Displacement   21581 t
`;

describe('pplan-macs3-condition.util', () => {
  it('parses drafts, displacement, density and bunkers = HFO+LO+MDO', () => {
    const s = parseMacs3ConditionSummaryText(SAMPLE_TEXT);
    expect(s.vesselName).toBe('Judith');
    expect(s.voyageNo).toBe('146');
    expect(s.densitySeawater).toBe('1.0080');
    expect(s.draftForeM).toBe('7.84');
    expect(s.draftMidM).toBe('8.01');
    expect(s.draftAftM).toBe('8.18');
    expect(s.heavyFuelT).toBe('420');
    expect(s.lubricOilT).toBe('49');
    expect(s.marineDieselT).toBe('45');
    expect(s.bunkersMt).toBe('514');
    expect(s.freshWaterT).toBe('68');
    expect(s.ballastWaterT).toBe('3816');
    expect(s.gmCorrectedM).toBe('1.69');
    expect(s.containerMt).toBe('9592');
    expect(s.displacementT).toBe('21581');
    expect(macs3ConditionHasUsefulFields(s)).toBe(true);
  });

  it('reads MACS3 rows where the value is printed to the right of the label', () => {
    const s = parseMacs3ConditionSummaryItems([
      { str: 'Vessel name: Judith', x: 58, y: 738 },
      { str: 'Voyage No:147', x: 340, y: 738 },
      { str: 'Density of Seawater:', x: 58, y: 631 },
      { str: '1.0000 t/m3 .', x: 257, y: 631 },
      { str: 'FRESH WATER', x: 58, y: 601 },
      { str: '71 t .', x: 293, y: 601 },
      { str: 'HEAVY FUEL O.', x: 58, y: 585 },
      { str: '666 t .', x: 287, y: 585 },
      { str: 'Draught Fore (P)', x: 340, y: 585 },
      { str: '8.47 m', x: 534, y: 585 },
      { str: 'LUBRIC.OIL', x: 58, y: 570 },
      { str: '49 t .', x: 293, y: 570 },
      { str: 'Draught Mid (P)', x: 340, y: 570 },
      { str: '8.62 m', x: 534, y: 570 },
      { str: 'MAR.DIESEL O.', x: 58, y: 555 },
      { str: '39 t .', x: 293, y: 555 },
      { str: 'Draught Aft (P)', x: 340, y: 555 },
      { str: '8.78 m', x: 534, y: 555 },
      { str: "GM' (corrected)", x: 340, y: 524 },
      { str: '1.56 m', x: 534, y: 524 },
      { str: 'BALLAST WATER', x: 58, y: 509 },
      { str: '3661 t .', x: 282, y: 509 },
      { str: 'GM Limit', x: 340, y: 509 },
      { str: '0.55 m', x: 534, y: 509 },
      { str: 'Container', x: 58, y: 402 },
      { str: '11435 t .', x: 276, y: 402 },
      { str: 'Deadweight', x: 340, y: 402 },
      { str: '16268 t', x: 531, y: 402 },
      { str: '1107 TEU .', x: 264, y: 387 },
      { str: 'Light Ship', x: 340, y: 387 },
      { str: '7245 t', x: 537, y: 387 },
      { str: 'No. of Containers', x: 58, y: 372 },
      { str: '659 .', x: 293, y: 372 },
      { str: 'Displacement', x: 340, y: 372 },
      { str: '23513 t', x: 531, y: 372 },
    ]);
    expect(s.draftForeM).toBe('8.47');
    expect(s.draftMidM).toBe('8.62');
    expect(s.draftAftM).toBe('8.78');
    expect(s.displacementT).toBe('23513');
    expect(s.densitySeawater).toBe('1.0000');
    expect(s.heavyFuelT).toBe('666');
    expect(s.lubricOilT).toBe('49');
    expect(s.marineDieselT).toBe('39');
    expect(s.bunkersMt).toBe('754');
    expect(s.containerMt).toBe('11435');
    expect(s.ballastWaterT).toBe('3661');
    expect(s.freshWaterT).toBe('71');
    expect(s.gmCorrectedM).toBe('1.56');
    expect(s.deadweightT).toBe('16268');
  });

  it('returns empty useful check for blank text', () => {
    const s = parseMacs3ConditionSummaryText('');
    expect(s.displacementT).toBe('');
    expect(s.draftForeM).toBe('');
    expect(s.bunkersMt).toBe('');
    expect(s.densitySeawater).toBe('');
    expect(s.gmCorrectedM).toBe('');
    expect(s.containerMt).toBe('');
    expect(s.ballastWaterT).toBe('');
    expect(s.freshWaterT).toBe('');
    expect(macs3ConditionHasUsefulFields(s)).toBe(false);
  });
});
