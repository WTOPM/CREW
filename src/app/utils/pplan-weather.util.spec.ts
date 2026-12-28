import { describe, expect, it } from 'vitest';
import { createEmptyAppData } from '../data/empty-app-data';
import type { PplanPilotPort } from '../models/pplan-pilot-library.models';
import {
  buildPplanWeatherFill,
  buildPplanWeatherFillFromData,
  pplanMetareaOf,
} from './pplan-weather.util';

function port(
  partial: Partial<PplanPilotPort> & Pick<PplanPilotPort, 'id' | 'name'>,
): PplanPilotPort {
  return {
    search: partial.name.toLowerCase(),
    book: 'NP18',
    paragraph: '1.1',
    page: 1,
    position: '',
    lat: null,
    lon: null,
    depthNote: '',
    picks: {
      reporting: [],
      bridges: [],
      traffic: [],
      noGo: [],
      pilotage: [],
      anchorages: [],
    },
    ...partial,
  };
}

const aarhus = port({ id: 'arh', name: 'Århus', lat: 56.153983, lon: 10.236983 });
const goteborg = port({
  id: 'got',
  name: 'Göteborgs Hamn',
  lat: 57.688217,
  lon: 11.854733,
});
const alger = port({ id: 'alg', name: 'Alger', lat: 36.77, lon: 3.06, book: 'NP' });

const route = [
  { lat: 56.153983, lon: 10.236983 },
  { lat: 56.72955, lon: 11.924217 },
  { lat: 57.688217, lon: 11.854733 },
];

describe('pplan weather fill', () => {
  it('names METAREA I on the Aarhus–Gothenburg route', () => {
    expect(pplanMetareaOf(route[0]!)).toBe('I');
    expect(pplanMetareaOf({ lat: 36.77, lon: 3.06 })).toBe('III');
  });

  it('uses the route, not stale Home ports, and picks covering NAVTEX stations', () => {
    const fill = buildPplanWeatherFill({
      homeDep: 'Alger',
      homeArr: 'La Spezia',
      ports: [aarhus, goteborg, alger],
      route,
      alrs: 'ALRS 1(1), 2(1), 3(1), 4, 5',
    });
    expect(fill).not.toBeNull();
    expect(fill!.lines[0]).toContain('Århus');
    expect(fill!.lines[0]).toContain('Göteborgs Hamn');
    expect(fill!.lines[0]).not.toContain('Alger');
    expect(fill!.lines[1]).toContain('METAREA I');
    expect(fill!.lines[2]).toContain('NAVTEX 518 kHz');
    expect(fill!.lines[2]).toContain('United Kingdom');
    expect(fill!.lines[3]).toContain('ALRS 3(1)');
    expect(fill!.stations).toHaveLength(3);
    expect(fill!.stations[0]?.name).toContain('Grimeton [I]');
    expect(fill!.stations.every((row) => row.frequency === '518 kHz')).toBe(true);
    expect(fill!.stations[0]?.timeUtc).toBe(
      '01:20, 05:20, 09:20, 13:20, 17:20, 21:20',
    );
  });

  it('reads the working waypoint list from AppData', () => {
    const data = createEmptyAppData();
    data.ship.portOfCall = 'Alger';
    data.ship.nextPortOfCall = 'La Spezia';
    data.pplanLibrary.vessel.publications.admiraltyListOfRadioSignals = 'ALRS 3(1)';
    data.pplanLibrary.draft.waypointList.rows = route.map((point, index) => ({
      id: `wp-${index}`,
      sourceIndex: index + 1,
      name: '',
      lat: point.lat,
      lon: point.lon,
      course: null,
      baseDistanceNm: 0,
      ukc: '',
      fixingMethod: '',
      fixIntervalMin: '',
      distanceOverrideNm: null,
      hidden: false,
    }));
    const fill = buildPplanWeatherFillFromData(data, [aarhus, goteborg]);
    expect(fill?.stations[0]?.frequency).toBe('518 kHz');
    expect(fill?.lines[0]).toContain('Passage');
  });
});
