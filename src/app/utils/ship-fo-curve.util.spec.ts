import { describe, expect, it } from 'vitest';
import { createDefaultShipSpeedTable } from '../models/ship-speeds.models';
import {
  collectShipFoRpmPoints,
  interpolateRpmFromSpeedKn,
  interpolateShipFoMtH,
  collectAheadSpeedRpmPoints,
  resolvedFoMtHForRpm,
} from './ship-fo-curve.util';

describe('ship FO curve interpolation', () => {
  it('interpolates FO between HALF 75/0.77 and FULL 100/1.35', () => {
    const speeds = createDefaultShipSpeedTable().map((row) => {
      if (row.id === 'halfAhead') return { ...row, rpm: '75', foMtH: '0.77' };
      if (row.id === 'fullAhead') return { ...row, rpm: '100', foMtH: '1.35' };
      return row;
    });
    const points = collectShipFoRpmPoints(speeds, []);
    const mid = interpolateShipFoMtH(points, 87.5);
    expect(mid?.exact).toBe(false);
    expect(mid?.value).toBeCloseTo(1.06, 5);
    expect(interpolateShipFoMtH(points, 100)?.value).toBeCloseTo(1.35, 5);
  });

  it('uses a blank curve RPM as an intermediate and keeps typed FO', () => {
    const speeds = createDefaultShipSpeedTable().map((row) => {
      if (row.id === 'halfAhead') return { ...row, rpm: '75', foMtH: '0.77' };
      if (row.id === 'fullAhead') return { ...row, rpm: '100', foMtH: '1.35' };
      return row;
    });
    const curve = [{ id: 'a', rpm: '87.5', foMtH: '' }];
    expect(resolvedFoMtHForRpm(speeds, curve, '87.5', '')).toEqual({
      foMtH: '1.06',
      interpolated: true,
    });
    expect(resolvedFoMtHForRpm(speeds, curve, '87.5', '1.02')).toEqual({
      foMtH: '1.02',
      interpolated: false,
    });
  });

  it('does not copy FULL AHEAD FO onto a higher SEA SPEED RPM', () => {
    const speeds = createDefaultShipSpeedTable().map((row) => {
      if (row.id === 'fullAhead') return { ...row, rpm: '100', foMtH: '1.35' };
      if (row.id === 'seaSpeed') return { ...row, rpm: '103', foMtH: '' };
      return row;
    });
    expect(resolvedFoMtHForRpm(speeds, [], '103', '')).toEqual({
      foMtH: '',
      interpolated: false,
    });
    expect(interpolateShipFoMtH(collectShipFoRpmPoints(speeds, []), 103)?.clamped).toBe(true);
  });

  it('ignores astern FO when building the consumption curve', () => {
    const speeds = createDefaultShipSpeedTable().map((row) => {
      if (row.id === 'fullAhead') return { ...row, rpm: '100', foMtH: '1.35' };
      if (row.id === 'halfAstern') return { ...row, rpm: '100', foMtH: '9.9' };
      return row;
    });
    expect(collectShipFoRpmPoints(speeds, [])).toEqual([{ rpm: 100, foMtH: 1.35 }]);
  });

  it('maps intermediate knots to RPM from telegraph speeds', () => {
    const speeds = createDefaultShipSpeedTable().map((row) => {
      if (row.id === 'halfAhead') return { ...row, rpm: '75', speedKn: '12' };
      if (row.id === 'fullAhead') return { ...row, rpm: '100', speedKn: '18' };
      return row;
    });
    const hit = interpolateRpmFromSpeedKn(collectAheadSpeedRpmPoints(speeds), 15);
    expect(hit?.value).toBeCloseTo(87.5, 5);
  });
});
