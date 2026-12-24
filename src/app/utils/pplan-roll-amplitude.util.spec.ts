import { describe, expect, it } from 'vitest';
import {
  estimatePplanRollAmplitude,
  formatPplanRollAmplitudeDeg,
  pplanResonantWaveLengthM,
  pplanVoyageRollAmplitudeDeg,
} from './pplan-roll-amplitude.util';

describe('pplan-roll-amplitude.util', () => {
  it('estimates moderate-sea resonant roll for a 15 s period', () => {
    const waveLengthM = pplanResonantWaveLengthM(15);
    expect(waveLengthM).toBeCloseTo(351.3, 1);

    const estimate = estimatePplanRollAmplitude('15.0');
    expect(estimate.steepness).toBeCloseTo(1.875 / waveLengthM!, 6);
    expect(estimate.amplitudeDeg).toBeCloseTo(6.1, 1);
    expect(formatPplanRollAmplitudeDeg(estimate.amplitudeDeg!)).toBe('6.1');
    expect(estimate.amplitudeDeg!).toBeLessThan(10);
  });

  it('does not use the weather-criterion steepness table', () => {
    const estimate = estimatePplanRollAmplitude('15');
    // IS Code table 2.3.4-4 gives s ≈ 0.0485 at 15 s. Moderate sea is much flatter.
    expect(estimate.steepness!).toBeLessThan(0.01);
  });

  it('keeps an entered amplitude and otherwise writes the estimate', () => {
    expect(pplanVoyageRollAmplitudeDeg('', '15.0')).toBe('6.1');
    expect(pplanVoyageRollAmplitudeDeg('4.0', '15.0')).toBe('4.0');
  });

  it('does not invent an amplitude without a rolling period', () => {
    const estimate = estimatePplanRollAmplitude('');
    expect(estimate.amplitudeDeg).toBeNull();
    expect(estimate.missing).toContain('rolling period');
    expect(pplanVoyageRollAmplitudeDeg('', '')).toBe('');
  });
});
