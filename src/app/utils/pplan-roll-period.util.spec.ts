import { describe, expect, it } from 'vitest';
import {
  estimatePplanRollPeriod,
  formatPplanRollPeriodS,
  pplanRollCoefficientC,
  pplanVoyageRollPeriodS,
} from './pplan-roll-period.util';

describe('pplan-roll-period.util', () => {
  it('matches the IS Code period for the Judith example', () => {
    const c = pplanRollCoefficientC(25.19, 8, 160.7);
    expect(c).toBeCloseTo(0.376, 3);
    const estimate = estimatePplanRollPeriod({
      gmM: '1.5',
      breadthM: '25.19',
      lbpM: '160.70',
      draftMidM: '8',
      draftFwdM: '',
      draftAftM: '',
    });
    expect(estimate.periodS).toBeCloseTo(15.5, 1);
    expect(formatPplanRollPeriodS(estimate.periodS!)).toBe('15.5');
    expect(estimate.outsideCodeRange).toBe(false);
  });

  it('uses the mean of FWD and AFT when Draft Mid is empty', () => {
    const estimate = estimatePplanRollPeriod({
      gmM: '1.56',
      breadthM: '25.19',
      lbpM: '160.70',
      draftMidM: '',
      draftFwdM: '7.8',
      draftAftM: '8.2',
    });
    expect(estimate.meanDraftM).toBeCloseTo(8, 5);
    expect(estimate.periodS).toBeGreaterThan(14);
    expect(estimate.periodS).toBeLessThan(16);
  });

  it('keeps a measured period and otherwise writes the estimate', () => {
    const estimate = estimatePplanRollPeriod({
      gmM: '1.5',
      breadthM: '25.19',
      lbpM: '160.70',
      draftMidM: '8',
      draftFwdM: '',
      draftAftM: '',
    });
    expect(pplanVoyageRollPeriodS('', estimate)).toBe('15.5');
    expect(pplanVoyageRollPeriodS('14.2', estimate)).toBe('14.2');
  });

  it('does not use LOA for the roll period when LBP is not a ship length', () => {
    const estimate = estimatePplanRollPeriod({
      gmM: '1.5',
      breadthM: '25.19',
      lbpM: '13.65',
      loaM: '170.15',
      draftMidM: '8',
      draftFwdM: '',
      draftAftM: '',
    });
    expect(estimate.periodS).toBeNull();
    expect(estimate.missing).toContain('LBP');
  });

  it('does not invent a period when GM or hull data is missing', () => {
    const estimate = estimatePplanRollPeriod({
      gmM: '1.56',
      breadthM: '',
      lbpM: '160.70',
      draftMidM: '8',
      draftFwdM: '',
      draftAftM: '',
    });
    expect(estimate.periodS).toBeNull();
    expect(estimate.missing).toContain('breadth');
    expect(pplanVoyageRollPeriodS('', estimate)).toBe('');
  });
});
