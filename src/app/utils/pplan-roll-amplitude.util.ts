/**
 * §1.5 rolling amplitude estimate for moderate weather over the passage.
 *
 * This is not the IS Code weather-criterion angle φ1. That angle is the roll
 * to windward in a severe dead-ship condition, and it is not written here.
 *
 * The figure is the Japanese resonant-roll amplitude used in the background
 * of that criterion (MSIS43 §3.5.4), with the sea changed to moderate weather:
 *
 *   φ = 0.7 · √(π · r · Θ / (2 · N))     degrees
 *   Θ = 180 · s
 *   s = Hs / λ
 *   λ = g · T² / (2π)
 *
 * Assumptions, so the field can be filled from the loading papers:
 * - WMO sea state 4, Moderate: significant wave height 1.25–2.5 m.
 *   Hs is the midpoint, 1.875 m, taken as the weather for the passage.
 * - Wave period equals the ship's rolling period (resonance).
 * - Beam seas. Over a passage the heading changes; this is the rolling case
 *   for that sea, not a measured angle and not a forecast for every heading.
 * - N = 0.02, the Bertin coefficient recommended for a ship with bilge keels.
 * - 0.7 reduces the regular-wave resonance to irregular waves.
 * - r = 1. The Condition Summary has no KG, and 1 is the upper effective
 *   wave-slope coefficient used with the IS Code. With r = 1 the formula is
 *   the resonant amplitude φ = √(π · Θ / (2 · N)).
 *
 * T is the rolling period already used in §1.5: the entered period, or the
 * IS Code estimate. The officer can replace the amplitude by hand.
 */

export const PPLAN_MODERATE_SEA_HS_M = 1.875;
export const PPLAN_ROLL_BERTIN_N = 0.02;
export const PPLAN_ROLL_EFFECTIVE_SLOPE_R = 1;
const GRAVITY_M_S2 = 9.81;
const IRREGULAR_WAVE_FACTOR = 0.7;

export interface PplanRollAmplitudeEstimate {
  amplitudeDeg: number | null;
  periodS: number | null;
  waveLengthM: number | null;
  steepness: number | null;
  missing: string[];
}

function parsePositive(raw: string): number | null {
  const n = Number(String(raw ?? '').trim().replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

export function formatPplanRollAmplitudeDeg(amplitudeDeg: number): string {
  return (Math.round(amplitudeDeg * 10) / 10).toFixed(1);
}

/** Deep-water wavelength for a wave period equal to the rolling period. */
export function pplanResonantWaveLengthM(periodS: number): number | null {
  if (!(periodS > 0)) return null;
  return (GRAVITY_M_S2 * periodS * periodS) / (2 * Math.PI);
}

export function estimatePplanRollAmplitude(periodS: string): PplanRollAmplitudeEstimate {
  const period = parsePositive(periodS);
  if (period == null) {
    return {
      amplitudeDeg: null,
      periodS: null,
      waveLengthM: null,
      steepness: null,
      missing: ['rolling period'],
    };
  }

  const waveLengthM = pplanResonantWaveLengthM(period);
  if (waveLengthM == null || waveLengthM <= 0) {
    return {
      amplitudeDeg: null,
      periodS: period,
      waveLengthM,
      steepness: null,
      missing: ['wave length'],
    };
  }

  const steepness = PPLAN_MODERATE_SEA_HS_M / waveLengthM;
  const waveSlopeDeg = 180 * steepness;
  const regularDeg = Math.sqrt(
    (Math.PI * PPLAN_ROLL_EFFECTIVE_SLOPE_R * waveSlopeDeg) / (2 * PPLAN_ROLL_BERTIN_N),
  );
  const amplitudeDeg = IRREGULAR_WAVE_FACTOR * regularDeg;
  return {
    amplitudeDeg,
    periodS: period,
    waveLengthM,
    steepness,
    missing: [],
  };
}

/** Entered amplitude wins. Otherwise the moderate-weather estimate, or empty. */
export function pplanVoyageRollAmplitudeDeg(enteredDeg: string, periodS: string): string {
  const entered = String(enteredDeg ?? '').trim();
  if (entered) return entered;
  const estimate = estimatePplanRollAmplitude(periodS);
  return estimate.amplitudeDeg == null ? '' : formatPplanRollAmplitudeDeg(estimate.amplitudeDeg);
}

export function pplanEstimatedRollAmplitudeText(periodS: string): string {
  const estimate = estimatePplanRollAmplitude(periodS);
  return estimate.amplitudeDeg == null ? '' : formatPplanRollAmplitudeDeg(estimate.amplitudeDeg);
}
