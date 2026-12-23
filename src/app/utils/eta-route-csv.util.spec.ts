import { describe, expect, it } from 'vitest';
import {
  applyCsvBindingNamesToLegs,
  canBindRouteCsvIndex,
  computeBoundLegDistancesNm,
  csvBindingPointName,
  etaRouteDdmToDecimal,
  etaRouteGpsDiffers,
  parseEtaRouteCsv,
  sumRouteDistanceNm,
} from './eta-route-csv.util';

const FIXTURE = `Name;LAT;MIN;;LONG;MIN;;Course;Distance;TTL Dist.;
berth;56;09.239;N;10;14.219;E;;;;
BUGHT;56;09.601;N;10;14.765;E;040.0;0.473;0.473;
PILOT ARHUS LT;56;08.989;N;10;17.028;E;115.9;1.402;1.875;
Pilot off;56;08.716;N;10;17.966;E;117.6;0.590;2.465;
SLETTERHAGE LTH;56;05.377;N;10;30.623;E;115.3;7.812;10.277;
`;

describe('eta-route-csv.util', () => {
  it('parses ECDIS semicolon CSV with 1-based indices and DDM coords', () => {
    const { points, warnings } = parseEtaRouteCsv(FIXTURE);
    expect(warnings).toEqual([]);
    expect(points).toHaveLength(5);
    expect(points[0]).toMatchObject({
      index: 1,
      name: 'berth',
      distanceNm: 0,
      course: null,
    });
    expect(points[0]?.lat).toBeCloseTo(56 + 9.239 / 60, 5);
    expect(points[0]?.lon).toBeCloseTo(10 + 14.219 / 60, 5);
    expect(points[2]).toMatchObject({
      index: 3,
      name: 'PILOT ARHUS LT',
      distanceNm: 1.402,
      ttlDistNm: 1.875,
      course: 115.9,
    });
  });

  it('accepts comma decimals', () => {
    const { points } = parseEtaRouteCsv(
      `Name;LAT;MIN;;LONG;MIN;;Course;Distance;TTL Dist.;
A;56;09,239;N;10;14,219;E;;;
B;56;09,601;N;10;14,765;E;040,0;0,473;0,473;
`,
    );
    expect(points).toHaveLength(2);
    expect(points[1]?.distanceNm).toBeCloseTo(0.473, 5);
  });

  it('sums Distance from exclusive start to inclusive end', () => {
    const { points } = parseEtaRouteCsv(FIXTURE);
    // #1 berth → #5 SLETTERHAGE: 0.473+1.402+0.590+7.812 = 10.277 → 10.3 tenths
    expect(sumRouteDistanceNm(points, 1, 5)).toBe(10.3);
    // #3 → #5: 0.590+7.812 = 8.402 → 8.4
    expect(sumRouteDistanceNm(points, 3, 5)).toBe(8.4);
    expect(sumRouteDistanceNm(points, 5, 5)).toBe(0);
    expect(sumRouteDistanceNm(points, 2, 1)).toBe(0);
  });

  it('etaRouteDdmToDecimal handles hemispheres', () => {
    expect(etaRouteDdmToDecimal('56', '09.239', 'N', 'lat')).toBeGreaterThan(0);
    expect(etaRouteDdmToDecimal('56', '09.239', 'S', 'lat')).toBeLessThan(0);
    expect(etaRouteDdmToDecimal('10', '14.219', 'W', 'lon')).toBeLessThan(0);
  });

  it('etaRouteGpsDiffers uses a small epsilon', () => {
    expect(etaRouteGpsDiffers({ lat: 56.1, lon: 10.2 }, { lat: 56.1, lon: 10.2 })).toBe(false);
    expect(etaRouteGpsDiffers({ lat: 56.1, lon: 10.2 }, { lat: 56.2, lon: 10.2 })).toBe(true);
    expect(etaRouteGpsDiffers(null, { lat: 56.1, lon: 10.2 })).toBe(true);
  });

  it('computeBoundLegDistancesNm chains from CSV #1 then previous binding', () => {
    const { points } = parseEtaRouteCsv(FIXTURE);
    const rows = computeBoundLegDistancesNm(
      ['a', 'b', 'c'],
      [
        { legId: 'a', csvIndex: 3 },
        { legId: 'c', csvIndex: 5 },
      ],
      points,
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ legId: 'a', csvIndex: 3 });
    expect(rows[0]!.distanceNm).toBe(1.9);
    expect(rows[1]).toMatchObject({ legId: 'c', csvIndex: 5 });
    expect(rows[1]!.distanceNm).toBe(8.4);
  });

  it('canBindRouteCsvIndex enforces increasing order along legs', () => {
    const legs = ['a', 'b', 'c'];
    const bindings = [
      { legId: 'a', csvIndex: 3 },
      { legId: 'c', csvIndex: 8 },
    ];
    expect(canBindRouteCsvIndex(legs, bindings, 'b', 5)).toEqual({ ok: true });
    expect(canBindRouteCsvIndex(legs, bindings, 'b', 2).ok).toBe(false);
    expect(canBindRouteCsvIndex(legs, bindings, 'b', 8).ok).toBe(false);
  });

  it('copies waypoint names from bound CSV rows onto intermediate legs only', () => {
    const { points } = parseEtaRouteCsv(FIXTURE);
    const bindings = [
      { legId: 'mid', csvIndex: 3 },
      { legId: 'last', csvIndex: 5 },
    ];
    expect(csvBindingPointName(points, bindings, 'mid')).toBe('PILOT ARHUS LT');
    const legs = applyCsvBindingNamesToLegs(
      [
        { id: 'mid', toLabel: 'old' },
        { id: 'last', toLabel: '' },
      ],
      points,
      bindings,
    );
    expect(legs[0]!.toLabel).toBe('PILOT ARHUS LT');
    // Arrival / last leg keeps its own label (port), not CSV name.
    expect(legs[1]!.toLabel).toBe('');
  });
});
