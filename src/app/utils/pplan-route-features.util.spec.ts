import { describe, expect, it } from 'vitest';
import type { PplanRouteFeatureCatalog } from '../models/pplan-route-features.models';
import {
  matchPplanRouteBridges,
  matchPplanRouteReporting,
  pplanRouteMatchPoints,
} from './pplan-route-features.util';

const catalog: PplanRouteFeatureCatalog = {
  version: 1,
  reporting: [
    {
      id: 'box',
      stationName: 'GOFREP',
      remarks: 'Enter GOFREP area',
      kind: 'polygon',
      ring: [
        [59.2, 22],
        [59.2, 26],
        [60.1, 26],
        [60.1, 22],
      ],
    },
    {
      id: 'bight',
      stationName: 'German Bight VTS',
      remarks: 'Pass 7°10E from W',
      kind: 'lines',
      lines: [{ a: [53.5, 7.166667], b: [55, 7.166667], enter: 'eastbound' }],
    },
  ],
  bridges: [
    {
      id: 'near',
      name: 'Köhlbrandbrücke',
      lat: 53.521667,
      lon: 9.94,
      position: "53°31.30'N 9°56.40'E",
      verticalClearance: '49',
      horizontalClearance: '',
      cite: 'NP55',
      reachNm: 1.2,
    },
    {
      id: 'low',
      name: 'Rethe Lifting Bridge',
      lat: 53.504167,
      lon: 9.966667,
      position: "53°30.25'N 9°58.00'E",
      verticalClearance: '50 raised / 3.4 lowered',
      horizontalClearance: '42',
      cite: 'NP55',
      reachNm: 1.2,
    },
    {
      id: 'mid',
      name: 'Kattwyk Lifting Bridge',
      lat: 53.494167,
      lon: 9.951667,
      position: "53°29.65'N 9°57.10'E",
      verticalClearance: '50 raised / 4.6 lowered',
      horizontalClearance: '90',
      cite: 'NP55',
      reachNm: 1.2,
    },
    {
      id: 'far',
      name: 'Ölandsbron',
      lat: 56.679,
      lon: 16.395333,
      position: "56°40.74'N 16°23.72'E",
      verticalClearance: '34.9',
      horizontalClearance: '',
      cite: 'NP19',
      reachNm: 1.2,
    },
    {
      id: 'also',
      name: 'Harbour bridge',
      lat: 53.51,
      lon: 9.96,
      position: '',
      verticalClearance: '12',
      horizontalClearance: '',
      cite: 'NP55',
      reachNm: 1.2,
    },
  ],
};

describe('pplan route features', () => {
  it('reports the zone entry and snaps to a nearby waypoint', () => {
    const points = pplanRouteMatchPoints([
      { index: 1, lat: 58.5, lon: 23.0 },
      { index: 2, lat: 59.205, lon: 23.0 },
      { index: 3, lat: 59.6, lon: 24.0 },
    ]);
    const hits = matchPplanRouteReporting(catalog, points);
    expect(hits).toHaveLength(1);
    expect(hits[0]?.stationName).toBe('GOFREP');
    expect(hits[0]?.vhfChannel).toBe('');
    expect(hits[0]?.position.startsWith('WP 2 ')).toBe(true);
  });

  it('writes the crossing coordinates when no waypoint is close', () => {
    const points = pplanRouteMatchPoints([
      { index: 1, lat: 58.4, lon: 21.0 },
      { index: 2, lat: 59.8, lon: 24.5 },
    ]);
    const hits = matchPplanRouteReporting(catalog, points);
    expect(hits).toHaveLength(1);
    expect(hits[0]?.position.startsWith('WP ')).toBe(false);
    expect(hits[0]?.position).toContain('N');
  });

  it('does not invent an entry when the route starts inside the zone', () => {
    const points = pplanRouteMatchPoints([
      { index: 1, lat: 59.6, lon: 24.0 },
      { index: 2, lat: 59.7, lon: 24.5 },
    ]);
    expect(matchPplanRouteReporting(catalog, points)).toEqual([]);
  });

  it('reports German Bight only when the route crosses the line eastbound', () => {
    const east = matchPplanRouteReporting(
      catalog,
      pplanRouteMatchPoints([
        { index: 1, lat: 54.0, lon: 6.8 },
        { index: 2, lat: 53.9, lon: 8.0 },
      ]),
    );
    expect(east.map((row) => row.stationName)).toEqual(['German Bight VTS']);

    const west = matchPplanRouteReporting(
      catalog,
      pplanRouteMatchPoints([
        { index: 1, lat: 53.9, lon: 8.0 },
        { index: 2, lat: 54.0, lon: 6.8 },
      ]),
    );
    expect(west).toEqual([]);
  });

  it('keeps bridges on the route and the lowest clearances when over the Word cap', () => {
    const points = pplanRouteMatchPoints([
      { index: 1, lat: 53.53, lon: 9.93 },
      { index: 2, lat: 53.521667, lon: 9.94 },
      { index: 3, lat: 53.504167, lon: 9.966667 },
      { index: 4, lat: 53.494167, lon: 9.951667 },
      { index: 5, lat: 53.49, lon: 9.97 },
    ]);
    const hits = matchPplanRouteBridges(catalog, points);
    expect(hits.map((row) => row.name)).toEqual([
      'Harbour bridge',
      'Rethe Lifting Bridge',
      'Kattwyk Lifting Bridge',
    ]);
    expect(hits.some((row) => row.name === 'Ölandsbron')).toBe(false);
    expect(hits.find((row) => row.name === 'Rethe Lifting Bridge')?.verticalClearance).toContain(
      '3.4',
    );
    expect(hits[0]?.position.startsWith('WP 3 ')).toBe(true);
  });
});
