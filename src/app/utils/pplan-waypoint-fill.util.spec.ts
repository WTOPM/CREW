import { describe, expect, it } from 'vitest';
import { createEmptyAppData } from '../data/empty-app-data';
import type { PplanPilotPort } from '../models/pplan-pilot-library.models';
import { buildPplanUkcLegClearance } from './pplan-ukc-calc.util';
import {
  applyPplanWaypointAutoFill,
  buildPplanWaypointAutoFills,
} from './pplan-waypoint-fill.util';

function port(name: string, lat: number, lon: number): PplanPilotPort {
  return {
    id: name,
    name,
    search: name.toLowerCase(),
    book: 'NP18',
    paragraph: '1',
    page: 1,
    position: '',
    lat,
    lon,
    depthNote: '',
    picks: {
      reporting: [],
      bridges: [],
      traffic: [],
      noGo: [],
      pilotage: [],
      anchorages: [],
    },
  };
}

describe('pplan waypoint auto fill', () => {
  const points = [
    { index: 1, name: 'berth', lat: 56.154, lon: 10.237, course: null, distanceNm: 0 },
    { index: 2, name: 'Pilot off', lat: 56.145, lon: 10.298, course: 117.6, distanceNm: 0.59 },
    { index: 3, name: 'SEA', lat: 56.73, lon: 11.924, course: 34.3, distanceNm: 26 },
    { index: 4, name: 'SEGOT PSTN 1', lat: 57.573, lon: 11.645, course: 8.1, distanceNm: 2.58 },
    { index: 5, name: 'SEGOT BERTH', lat: 57.688, lon: 11.855, course: 51.9, distanceNm: 0.46 },
  ];
  const ports = [port('Århus', 56.154, 10.237), port('Göteborgs Hamn', 57.688, 11.855)];

  it('uses pilotage, coastal and the §1.1 intervals', () => {
    const data = createEmptyAppData();
    const fills = buildPplanWaypointAutoFills(points, data, ports);
    expect(fills.map((row) => row.phase)).toEqual([
      'pilotage',
      'pilotage',
      'openSea',
      'pilotage',
      'pilotage',
    ]);
    expect(fills[0]?.fixIntervalMin).toBe('6');
    expect(fills[2]?.fixIntervalMin).toBe('60');
    expect(fills[1]?.fixingMethod).toContain('GNSS / Visual');
    expect(fills[2]?.fixingMethod).toContain('34.3° / 26 NM');
    expect(fills[2]?.fixingMethod).toContain('GNSS / Radar');
    expect(fills[0]?.fixingMethod).toBe('GNSS / Visual');
  });

  it('keeps a value the officer already typed', () => {
    const data = createEmptyAppData();
    const filled = applyPplanWaypointAutoFill(
      [{ ...points[2]!, ukc: '3.2', fixingMethod: 'Visual', fixIntervalMin: '10' }],
      data,
      ports,
    );
    expect(filled[0]?.ukc).toBe('3.2');
    expect(filled[0]?.fixingMethod).toBe('Visual');
    expect(filled[0]?.fixIntervalMin).toBe('10');
  });

  it('writes the 2M-0103 UKC of the leg when the calculation inputs exist', () => {
    const data = createEmptyAppData();
    data.pplanLibrary.vessel.loaM = '170.15';
    data.pplanLibrary.vessel.breadthM = '25.19';
    data.pplanLibrary.vessel.fwAllowanceMm = '132';
    data.pplanLibrary.draft.ukc.draftFwdM = '8.0';
    data.pplanLibrary.draft.ukc.draftAftM = '8.2';
    data.pplanLibrary.draft.ukc.displacementT = '4985';
    data.pplanLibrary.draft.ukc.densityDep = '1.020';
    data.pplanLibrary.draft.ukc.densitySea = '1.025';
    data.pplanLibrary.draft.ukc.densityArr = '1.015';
    data.pplanLibrary.draft.ukc.legs.dep.maxTransitSpeedKn = '10';
    data.pplanLibrary.draft.ukc.legs.sea.maxTransitSpeedKn = '16';
    data.pplanLibrary.draft.ukc.legs.arr.maxTransitSpeedKn = '7';
    data.pplanLibrary.draft.ukc.legs.dep.chartDepthM = '11';
    data.pplanLibrary.draft.ukc.legs.sea.chartDepthM = '23';
    data.pplanLibrary.draft.ukc.legs.arr.chartDepthM = '15';
    data.pplanLibrary.draft.ukc.legs.dep.listAllowanceM = '0.6';
    data.pplanLibrary.draft.ukc.legs.sea.listAllowanceM = '0.8';
    data.pplanLibrary.draft.ukc.legs.arr.listAllowanceM = '0.6';
    data.pplanLibrary.draft.ukc.legs.dep.catzocAllowanceM = '-0.5';
    data.pplanLibrary.draft.ukc.legs.sea.catzocAllowanceM = '-1';
    data.pplanLibrary.draft.ukc.legs.arr.catzocAllowanceM = '-0.5';
    data.pplanLibrary.draft.ukc.legs.dep.tideHeightM = '1.5';
    data.pplanLibrary.draft.ukc.legs.sea.tideHeightM = '0';
    data.pplanLibrary.draft.ukc.legs.arr.tideHeightM = '0.5';
    data.pplanLibrary.draft.ukc.legs.dep.seaStateAllowanceM = '-0.5';
    data.pplanLibrary.draft.ukc.legs.sea.seaStateAllowanceM = '-3';
    data.pplanLibrary.draft.ukc.legs.arr.seaStateAllowanceM = '-0.5';
    data.pplanLibrary.draft.ukc.legs.dep.masterCorrectionM = '-0.5';
    data.pplanLibrary.draft.ukc.legs.sea.masterCorrectionM = '-0.5';
    data.pplanLibrary.draft.ukc.legs.arr.masterCorrectionM = '-0.5';

    const dep = buildPplanUkcLegClearance(data, 'dep');
    expect(dep.missing).toEqual([]);
    expect(dep.ukcM).toBe('1.90');
    const fills = buildPplanWaypointAutoFills(points, data, ports);
    expect(fills[0]?.ukc).toBe(dep.ukcM);
    expect(fills[1]?.ukc).toBe(dep.ukcM);
    expect(fills[2]?.leg).toBe('sea');
    expect(fills[2]?.ukc).toBe(buildPplanUkcLegClearance(data, 'sea').ukcM);
    expect(fills[4]?.ukc).toBe(buildPplanUkcLegClearance(data, 'arr').ukcM);
  });
});
