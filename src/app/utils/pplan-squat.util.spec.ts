import { describe, expect, it } from 'vitest';
import { createDefaultShipSpeedTable } from '../models/ship-speeds.models';
import { createDefaultPplanUkcVoyageBlock, createDefaultPplanVesselSettings } from '../models/pplan.models';
import {
  buildPplanSquat,
  buildPplanSquatTable,
  buildPplanSquatTrial,
  pplanBlockCoefficient,
  pplanSquatM,
} from './pplan-squat.util';

describe('pplan squat §1.3', () => {
  it('uses open, canal and confined squat factors', () => {
    const cb = pplanBlockCoefficient(20000, 1.025, 160, 25, 8);
    expect(cb).toBeCloseTo(20000 / 1.025 / (160 * 25 * 8), 8);
    expect(pplanSquatM(cb!, 16, 'open')).toBeCloseTo((cb! * 16 * 16) / 100, 8);
    expect(pplanSquatM(cb!, 16, 'canal')).toBeCloseTo((1.43 * cb! * 16 * 16) / 100, 8);
    expect(pplanSquatM(cb!, 10, 'confined')).toBeCloseTo((2 * cb! * 10 * 10) / 100, 8);
  });

  it('adds the maximum leg squat to both departure draughts', () => {
    const vessel = createDefaultPplanVesselSettings();
    vessel.lbpM = '160';
    vessel.loaM = '170';
    vessel.breadthM = '25';
    const ukc = createDefaultPplanUkcVoyageBlock();
    ukc.draftFwdM = '7.8';
    ukc.draftAftM = '8.2';
    ukc.displacementT = '20000';
    ukc.densityDep = '1.010';
    ukc.densitySea = '1.025';
    ukc.densityArr = '1.015';
    ukc.legs.dep.maxTransitSpeedKn = '10';
    ukc.legs.sea.maxTransitSpeedKn = '16';
    ukc.legs.arr.maxTransitSpeedKn = '8';
    const result = buildPplanSquat({
      vessel,
      ukc,
      draftMidM: '8.0',
      speeds: createDefaultShipSpeedTable(),
    });
    expect(result.lengthSource).toBe('LBP');
    expect(result.missing).toEqual([]);
    expect(result.legs.dep.water).toBe('confined');
    expect(result.legs.sea.water).toBe('open');
    const max = Math.max(
      Number(result.legs.dep.squatM),
      Number(result.legs.sea.squatM),
      Number(result.legs.arr.squatM),
    );
    expect(result.maxSquatM).toBe(max.toFixed(2));
    expect(result.draftFwdInclM).toBe((7.8 + max).toFixed(2));
    expect(result.draftAftInclM).toBe((8.2 + max).toFixed(2));
  });

  it('lists the missing squat inputs', () => {
    const result = buildPplanSquat({
      vessel: createDefaultPplanVesselSettings(),
      ukc: createDefaultPplanUkcVoyageBlock(),
      draftMidM: '',
      speeds: createDefaultShipSpeedTable(),
    });
    expect(result.maxSquatM).toBe('');
    expect(result.missing).toEqual(
      expect.arrayContaining(['LBP', 'breadth', 'draught', 'displacement', 'dep speed', 'dep density']),
    );
  });

  it('does not use LOA in the squat CB when LBP is not a ship length', () => {
    const vessel = createDefaultPplanVesselSettings();
    vessel.loaM = '170.15';
    vessel.lbpM = '13.65';
    vessel.breadthM = '25.19';
    const ukc = createDefaultPplanUkcVoyageBlock();
    ukc.draftFwdM = '8.47';
    ukc.draftAftM = '8.78';
    ukc.displacementT = '23513';
    ukc.densityDep = '1.0000';
    ukc.densitySea = '1.025';
    ukc.densityArr = '1.025';
    ukc.legs.dep.maxTransitSpeedKn = '8.7';
    ukc.legs.sea.maxTransitSpeedKn = '16';
    ukc.legs.arr.maxTransitSpeedKn = '8.7';
    const result = buildPplanSquat({
      vessel,
      ukc,
      draftMidM: '8.62',
      speeds: createDefaultShipSpeedTable(),
    });
    expect(result.lengthSource).toBe('');
    expect(result.warnings.some((text) => text.includes('LBP 13.65'))).toBe(true);
    expect(result.missing).toContain('LBP');
    expect(result.draftFwdInclM).toBe('');
    expect(result.legs.sea.squatM).toBe('');
  });

  it('calculates open, canal and confined squat for one entered speed', () => {
    const vessel = createDefaultPplanVesselSettings();
    vessel.lbpM = '160';
    vessel.breadthM = '25';
    const ukc = createDefaultPplanUkcVoyageBlock();
    ukc.draftFwdM = '7.8';
    ukc.draftAftM = '8.2';
    ukc.displacementT = '20000';
    ukc.densitySea = '1.025';
    const trial = buildPplanSquatTrial({
      vessel,
      ukc,
      draftMidM: '8.0',
      speedKn: '12',
      densityLeg: 'sea',
    });
    const cb = 20000 / 1.025 / (160 * 25 * 8);
    expect(trial.missing).toEqual([]);
    expect(trial.cb).toBe(cb.toFixed(3));
    expect(trial.openM).toBe(((cb * 12 * 12) / 100).toFixed(2));
    expect(trial.canalM).toBe(((1.43 * cb * 12 * 12) / 100).toFixed(2));
    expect(trial.confinedM).toBe(((2 * cb * 12 * 12) / 100).toFixed(2));
    expect(trial.draftFwdConfinedM).toBe((7.8 + Number(trial.confinedM)).toFixed(2));
  });

  it('builds a speed table from the ship speed orders', () => {
    const vessel = createDefaultPplanVesselSettings();
    vessel.lbpM = '160';
    vessel.breadthM = '25';
    const ukc = createDefaultPplanUkcVoyageBlock();
    ukc.draftFwdM = '7.8';
    ukc.draftAftM = '8.2';
    ukc.displacementT = '20000';
    ukc.densitySea = '1.025';
    const speeds = createDefaultShipSpeedTable();
    speeds.find((row) => row.id === 'fullAhead')!.speedKn = '16';
    speeds.find((row) => row.id === 'slowAhead')!.speedKn = '8,7';
    const table = buildPplanSquatTable({
      vessel,
      ukc,
      draftMidM: '8.0',
      speeds,
    });
    const cb = 20000 / 1.025 / (160 * 25 * 8);
    expect(table.missing).toEqual([]);
    expect(table.densityLeg).toBe('sea');
    expect(table.rows.map((row) => row.id)).toEqual(['fullAhead', 'slowAhead']);
    expect(table.rows[0].openM).toBe(((cb * 16 * 16) / 100).toFixed(2));
    expect(table.rows[0].canalM).toBe(((1.43 * cb * 16 * 16) / 100).toFixed(2));
    expect(table.rows[1].confinedM).toBe(((2 * cb * 8.7 * 8.7) / 100).toFixed(2));
  });
});
