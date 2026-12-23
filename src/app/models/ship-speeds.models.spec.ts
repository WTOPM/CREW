import { describe, expect, it } from 'vitest';
import {
  SHIP_SPEED_ORDER_IDS,
  createDefaultShipSpeedTable,
  normalizeShipFoCurve,
  normalizeShipSpeedTable,
  shipSpeedsFingerprint,
  shipSpeedTableFilledCount,
  shipSpeedTableHasValues,
} from './ship-speeds.models';

describe('ship-speeds.models', () => {
  it('createDefaultShipSpeedTable has all telegraph orders empty', () => {
    const table = createDefaultShipSpeedTable();
    expect(table.map((r) => r.id)).toEqual([...SHIP_SPEED_ORDER_IDS]);
    expect(table.every((r) => r.rpm === '' && r.speedKn === '' && r.foMtH === '')).toBe(true);
    expect(table[0].label).toBe('SEA SPEED');
    expect(table[5].label).toBe('STOP');
    expect(table[8].label).toBe('HALF ASTERN');
    expect(table.some((row) => (row.id as string) === 'fullAstern')).toBe(false);
  });

  it('normalizeShipSpeedTable is additive and keeps fixed order', () => {
    const normalized = normalizeShipSpeedTable([
      { id: 'fullAstern', rpm: '45', speedKn: '3.5', foMtH: '0.4' },
      { id: 'halfAstern', rpm: '75', speedKn: '12.5', foMtH: '0.77' },
      { id: 'seaSpeed', rpm: ' 90 ', speedKn: '18.5', foMtH: ' 1.35 ' },
      { id: 'unknown', rpm: '1', speedKn: '1' },
    ]);
    expect(normalized).toHaveLength(SHIP_SPEED_ORDER_IDS.length);
    expect(normalized[0]).toEqual({
      id: 'seaSpeed',
      label: 'SEA SPEED',
      rpm: '90',
      speedKn: '18.5',
      foMtH: '1.35',
    });
    expect(normalized[1].rpm).toBe('');
    expect(normalized[1].foMtH).toBe('');
    expect(normalized[8]).toEqual({
      id: 'halfAstern',
      label: 'HALF ASTERN',
      rpm: '75',
      speedKn: '12.5',
      foMtH: '',
    });
    expect(normalized.some((row) => (row.id as string) === 'fullAstern')).toBe(false);
    expect(shipSpeedTableHasValues(normalized)).toBe(true);
    expect(shipSpeedTableFilledCount(normalized)).toBe(2);
  });

  it('normalizeShipSpeedTable accepts a map keyed by id', () => {
    const normalized = normalizeShipSpeedTable({
      stop: { rpm: '0', speedKn: '0', foMtH: '0.3' },
    });
    expect(normalized[5]).toMatchObject({ id: 'stop', rpm: '0', speedKn: '0', foMtH: '0.3' });
  });

  it('normalizeShipSpeedTable returns defaults for garbage input', () => {
    expect(normalizeShipSpeedTable(null)).toEqual(createDefaultShipSpeedTable());
    expect(normalizeShipSpeedTable('x')).toEqual(createDefaultShipSpeedTable());
  });

  it('normalizeShipFoCurve keeps RPM rows and drops garbage', () => {
    expect(normalizeShipFoCurve(null)).toEqual([]);
    const rows = normalizeShipFoCurve([
      { id: 'a', rpm: ' 87.5 ', foMtH: '' },
      { rpm: '100', foMtH: '1.35' },
      'bad',
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ id: 'a', rpm: '87.5', foMtH: '' });
    expect(rows[1]?.rpm).toBe('100');
    expect(rows[1]?.foMtH).toBe('1.35');
    expect(rows[1]?.id).toBeTruthy();
  });

  it('shipSpeedsFingerprint changes only when a speed or FO cell changes', () => {
    const speeds = createDefaultShipSpeedTable();
    const same = shipSpeedsFingerprint(speeds, []);
    expect(shipSpeedsFingerprint(speeds, [])).toBe(same);
    const edited = speeds.map((row) =>
      row.id === 'seaSpeed' ? { ...row, rpm: '90', speedKn: '18.5' } : row,
    );
    expect(shipSpeedsFingerprint(edited, [])).not.toBe(same);
  });
});
