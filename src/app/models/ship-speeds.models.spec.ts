import { describe, expect, it } from 'vitest';
import {
  SHIP_SPEED_ORDER_IDS,
  createDefaultShipSpeedTable,
  normalizeShipSpeedTable,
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
    expect(table[9].label).toBe('FULL ASTERN');
  });

  it('normalizeShipSpeedTable is additive and keeps fixed order', () => {
    const normalized = normalizeShipSpeedTable([
      { id: 'fullAstern', rpm: '45', speedKn: '3.5', foMtH: '0.4' },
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
    expect(normalized[9]).toEqual({
      id: 'fullAstern',
      label: 'FULL ASTERN',
      rpm: '45',
      speedKn: '3.5',
      foMtH: '0.4',
    });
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
});
