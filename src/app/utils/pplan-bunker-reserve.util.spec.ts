import { describe, expect, it } from 'vitest';
import { createEmptyAppData } from '../data/empty-app-data';
import { createDefaultPplanLibrary } from '../models/pplan.models';
import {
  calcPplanBunkerReserve,
  pplanBunkerRobFromHeavyFuel,
  resolvePplanBunkerWordValues,
} from './pplan-bunker-reserve.util';

function speedsHalfFull() {
  return createEmptyAppData().shipSpeeds.map((row) => {
    if (row.id === 'halfAhead') return { ...row, rpm: '75', speedKn: '12', foMtH: '0.77' };
    if (row.id === 'fullAhead') return { ...row, rpm: '100', speedKn: '18', foMtH: '1.35' };
    return row;
  });
}

describe('pplan bunker reserve §1.2', () => {
  it('uses interpolated FO and 3-day ocean reserve', () => {
    const data = createEmptyAppData();
    data.etaLibrary.draft.legs = [
      { id: 'l1', distanceNm: 180, speedKnots: 15, toLabel: '', etaUtcOffsetHours: null, toGps: null, fuelRawEvent: '' },
    ];
    data.etaLibrary.draft.departureDate = '2026-12-21';
    data.etaLibrary.draft.departureTime = '12:00';
    const bunker = createDefaultPplanLibrary().draft.bunkerReserve;
    const calc = calcPplanBunkerReserve({
      eta: data.etaLibrary.draft,
      speeds: speedsHalfFull(),
      curve: [],
      ukc: data.pplanLibrary.draft.ukc,
      bunker,
    });
    expect(calc).not.toBeNull();
    // 180 NM / 15 kn = 12 h; 15 kn sits halfway 12→18 so RPM 87.5 and FO 1.06
    expect(calc!.hours).toBeCloseTo(12, 5);
    expect(calc!.foMtH).toBeCloseTo(1.06, 5);
    expect(calc!.requiredLabel).toBe('13');
    expect(calc!.reserveDays).toBe(3);
    expect(calc!.reserveLabel).toBe('76');
    expect(calc!.totalLabel).toBe('89');
  });

  it('sums FO from each ETA leg speed on the telegraph table', () => {
    const data = createEmptyAppData();
    data.shipSpeeds = data.shipSpeeds.map((row) => {
      if (row.id === 'seaSpeed') return { ...row, rpm: '103', speedKn: '17', foMtH: '1.35' };
      if (row.id === 'fullAhead') return { ...row, rpm: '100', speedKn: '16', foMtH: '1.35' };
      if (row.id === 'halfAhead') return { ...row, rpm: '75', speedKn: '12.5', foMtH: '0.77' };
      if (row.id === 'slowAhead') return { ...row, rpm: '54', speedKn: '8.7', foMtH: '0.52' };
      if (row.id === 'deadSlowAhead') return { ...row, rpm: '35', speedKn: '5.4', foMtH: '0.41' };
      if (row.id === 'stop') return { ...row, rpm: '0', speedKn: '0', foMtH: '0' };
      return row;
    });
    data.etaLibrary.draft.departureDate = '2026-12-22';
    data.etaLibrary.draft.departureTime = '03:26';
    data.etaLibrary.draft.legs = [
      { id: 'l1', distanceNm: 38.6, speedKnots: 12, toLabel: 'BRU PILOT', etaUtcOffsetHours: null, toGps: null, fuelRawEvent: '' },
      { id: 'l2', distanceNm: 1.3, speedKnots: 12.5, toLabel: 'BRU LOCK', etaUtcOffsetHours: null, toGps: null, fuelRawEvent: '' },
      { id: 'l3', distanceNm: 52, speedKnots: 5.2, toLabel: 'HOLTENAU LOCK', etaUtcOffsetHours: null, toGps: null, fuelRawEvent: '' },
      { id: 'l4', distanceNm: 9.3, speedKnots: 11, toLabel: 'KIEL PILOT OFF', etaUtcOffsetHours: null, toGps: null, fuelRawEvent: '' },
      { id: 'l5', distanceNm: 394.1, speedKnots: 16, toLabel: 'LTKLJ PILOT', etaUtcOffsetHours: null, toGps: null, fuelRawEvent: '' },
      { id: 'l6', distanceNm: 8.8, speedKnots: 8.8, toLabel: 'KLAIPEDA', etaUtcOffsetHours: null, toGps: null, fuelRawEvent: '' },
    ];
    const calc = calcPplanBunkerReserve({
      eta: data.etaLibrary.draft,
      speeds: data.shipSpeeds,
      curve: [],
      ukc: data.pplanLibrary.draft.ukc,
      bunker: createDefaultPplanLibrary().draft.bunkerReserve,
    });
    expect(calc).not.toBeNull();
    expect(calc!.hours).toBeCloseTo(39.797, 3);
    expect(calc!.foMtH).toBeCloseTo(1.028, 3);
    expect(calc!.requiredLabel).toBe('41');
    expect(calc!.reserveLabel).toBe('74');
    expect(calc!.totalLabel).toBe('115');
    expect(calc!.note).toContain('6 ETA leg speeds');
    expect(calc!.note).not.toContain('54.553');
  });

  it('coastal reserve is 2 days and Word keeps manual ROB', () => {
    const data = createEmptyAppData();
    data.etaLibrary.draft.legs = [
      { id: 'l1', distanceNm: 120, speedKnots: 12, toLabel: '', etaUtcOffsetHours: null, toGps: null, fuelRawEvent: '' },
    ];
    const bunker = {
      ...createDefaultPplanLibrary().draft.bunkerReserve,
      activeFuel: 'hs' as const,
      passageKind: 'coastal' as const,
      robHs: '420',
      robLs: '145',
    };
    const word = resolvePplanBunkerWordValues({
      eta: data.etaLibrary.draft,
      speeds: speedsHalfFull(),
      curve: [],
      ukc: data.pplanLibrary.draft.ukc,
      bunker,
    });
    // 10 h * 0.77 = 7.7 → 8; reserve 2*24*0.77 = 36.96 → 37; total 45
    expect(word.requiredHs).toBe('8');
    expect(word.reserveHs).toBe('37');
    expect(word.totalHs).toBe('45');
    expect(word.robHs).toBe('420');
    expect(word.requiredLs).toBe('');
  });

  it('writes Condition Summary heavy fuel into the selected FO column', () => {
    const bunker = createDefaultPplanLibrary().draft.bunkerReserve;
    expect(bunker.activeFuel).toBe('ls');
    const filled = pplanBunkerRobFromHeavyFuel(bunker, '666', 'overwrite-active');
    expect(filled.robLs).toBe('666');
    expect(filled.robHs).toBe('');

    const moved = pplanBunkerRobFromHeavyFuel(
      { ...filled, activeFuel: 'hs' },
      '666',
      'move-to-active',
      'ls',
    );
    expect(moved.robHs).toBe('666');
    expect(moved.robLs).toBe('');
  });
});
