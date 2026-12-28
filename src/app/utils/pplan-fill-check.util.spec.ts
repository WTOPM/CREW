import { describe, expect, it } from 'vitest';
import { createEmptyAppData } from '../data/empty-app-data';
import { createEmptyCrewMember } from '../models/crew.models';
import type { PplanPilotPort } from '../models/pplan-pilot-library.models';
import { createDefaultPplanLibrary } from '../models/pplan.models';
import { buildPplanFillCheck, type PplanFillCheckInput } from './pplan-fill-check.util';

function emptyInput(): PplanFillCheckInput {
  const data = createEmptyAppData();
  const lib = createDefaultPplanLibrary();
  return {
    ship: data.ship,
    eta: data.etaLibrary.draft,
    route: null,
    draft: lib.draft,
    vessel: lib.vessel,
    speeds: data.shipSpeeds,
    matchedDep: null,
    matchedArr: null,
    crew: [],
  };
}

function pilotPort(id: string, name: string): PplanPilotPort {
  return {
    id,
    name,
    search: name,
    book: '',
    paragraph: '',
    page: 0,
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
  };
}

function crewMember(rank: string, familyName: string) {
  const member = createEmptyCrewMember();
  member.rank = rank;
  member.familyName = familyName;
  member.givenNames = 'A';
  return member;
}

describe('buildPplanFillCheck', () => {
  it('starts empty and lists what still has to be loaded', () => {
    const check = buildPplanFillCheck(emptyInput());
    expect(check.percent).toBeLessThan(100);
    expect(check.ready).toBe(false);
    expect(check.steps.map((step) => step.n)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16,
    ]);
    expect(check.issues).toContain(
      'Enter the voyage number on P.PLAN. Enter on Home: departure port, arrival port, departure date, arrival date',
    );
    expect(check.issues).toContain('Enter the departure and arrival ports in ETA');
    expect(check.issues).toContain('Load the route file in ETA');
    expect(check.issues).toContain('Load the Condition Summary');
  });

  it('flags Home ports that do not match ETA', () => {
    const input = emptyInput();
    input.ship.portOfCall = 'HELSINKI';
    input.ship.nextPortOfCall = 'HAMBURG';
    input.eta.fromPort = 'BREMERHAVEN';
    input.eta.toPort = 'HAMBURG';
    const eta = buildPplanFillCheck(input).steps.find((step) => step.id === 'etaPorts');
    expect(eta?.status).toBe('mismatch');
    expect(eta?.todo).toBe('Make the Home ports the same as ETA');
  });

  it('accepts matching Home and ETA ports', () => {
    const input = emptyInput();
    input.ship.portOfCall = 'Helsinki';
    input.ship.nextPortOfCall = 'Hamburg';
    input.eta.fromPort = 'HELSINKI';
    input.eta.toPort = 'HAMBURG';
    const eta = buildPplanFillCheck(input).steps.find((step) => step.id === 'etaPorts');
    expect(eta?.status).toBe('done');
  });

  it('treats a high and low water table alone as Tide Tables Heights not loaded', () => {
    const input = emptyInput();
    input.ship.nextPortOfCall = 'HAMBURG';
    input.draft.tide.station = 'HAMBURG';
    input.draft.tide.days = [
      { date: '24.12.2026', events: [{ kind: 'HW', time: '12:00', heightM: '1.2' }] },
    ];
    const tide = buildPplanFillCheck(input).steps.find((step) => step.id === 'tideArr');
    expect(tide?.status).toBe('missing');
    expect(tide?.todo).toBe('Load Tide Tables Heights for arrival');
  });

  it('flags a loaded tide station that does not match the port', () => {
    const input = emptyInput();
    input.ship.portOfCall = 'HELSINKI';
    input.draft.tideDep.station = 'HAMBURG';
    input.draft.tideDep.hourly = [{ date: '01.01.2027', time: '00:00', heightM: '0.4' }];
    const tide = buildPplanFillCheck(input).steps.find((step) => step.id === 'tideDep');
    expect(tide?.status).toBe('mismatch');
  });

  it('does not treat Home arrival as the next-port ETA date', () => {
    const input = emptyInput();
    input.ship.voyageNumber = '112';
    input.ship.portOfCall = 'HAMBURG';
    input.ship.nextPortOfCall = 'BREMERHAVEN';
    input.ship.dateOfDeparture = '2026-12-24';
    input.ship.dateOfArrival = '2026-12-23';
    input.eta.fromPort = 'HAMBURG';
    input.eta.toPort = 'BREMERHAVEN';
    input.eta.departureDate = '2026-12-24';
    input.eta.arrivalDate = '';
    const home = buildPplanFillCheck(input).steps.find((step) => step.id === 'home');
    expect(home?.status).toBe('missing');
    expect(home?.detail).toContain('arrival date');
  });

  it('reaches 100% when every required step is filled', () => {
    const input = emptyInput();
    input.ship.voyageNumber = '111';
    input.ship.portOfCall = 'HELSINKI';
    input.ship.nextPortOfCall = 'HAMBURG';
    input.ship.dateOfDeparture = '2026-12-21';
    input.ship.dateOfArrival = '2026-12-24';
    input.ship.heightKeelToMastTop = '40';
    input.eta.fromPort = 'HELSINKI';
    input.eta.toPort = 'HAMBURG';
    input.eta.departureDate = '2026-12-21';
    input.eta.arrivalDate = '2026-12-24';
    input.route = {
      sourceName: 'route.csv',
      importedAt: '2026-12-21',
      routeFolder: '',
      routeNo: '',
      routeName: '',
      bindings: [],
      points: [
        { index: 1, name: 'A', lat: 60, lon: 24, course: null, distanceNm: 0, ttlDistNm: 0 },
        { index: 2, name: 'B', lat: 54, lon: 10, course: 180, distanceNm: 10, ttlDistNm: 10 },
      ],
    };
    input.draft.conditionSummarySourceName = 'condition.pdf';
    input.draft.ukc.draftFwdM = '7.8';
    input.draft.ukc.draftAftM = '8.2';
    input.draft.ukc.displacementT = '20000';
    input.draft.ukc.densityDep = '1.010';
    input.draft.ukc.densitySea = '1.025';
    input.draft.ukc.densityArr = '1.015';
    input.draft.loading.draftMidM = '8.0';
    input.draft.loading.bunkersMt = '500';
    input.draft.loading.gmCorrectedM = '1.5';
    input.draft.loading.rollingPeriodS = '15.0';
    input.draft.loading.rollingAmplitudeDeg = '6.1';
    input.draft.depNoTideTable = true;
    input.draft.tide.station = 'HAMBURG';
    input.draft.tide.days = [
      { date: '24.12.2026', events: [{ kind: 'HW', time: '12:00', heightM: '1.2' }] },
    ];
    input.draft.tide.hourly = [{ date: '24.12.2026', time: '12:00', heightM: '1.2' }];
    input.vessel.loaM = '180';
    input.vessel.breadthM = '28';
    input.vessel.lbpM = '170';
    input.vessel.aftDraftToHighestM = '30';
    input.vessel.fwAllowanceMm = '150';
    input.vessel.publications.admiraltySailingDirections = 'e-NP18';
    input.vessel.publications.admiraltyListOfLights = 'NP78';
    input.vessel.publications.admiraltyListOfRadioSignals = 'NP281';
    input.vessel.publications.navtexAreas = 'Tallinn';
    input.vessel.publications.admiraltyTideTables = 'Admiralty TotalTide';
    input.vessel.publications.weatherRouteing = 'not available';
    input.draft.bunkerReserve.activeFuel = 'ls';
    input.draft.bunkerReserve.robLs = '666';
    input.draft.bunkerReserve.requiredLs = '40';
    input.speeds = input.speeds.map((row) =>
      row.id === 'slowAhead' || row.id === 'fullAhead' ? { ...row, speedKn: '12' } : row,
    );
    for (const leg of ['dep', 'sea', 'arr'] as const) {
      input.draft.ukc.legs[leg].csvPointIndex = '1';
      input.draft.ukc.legs[leg].chartDepthM = '12';
    }
    input.draft.waypointList.rows = [
      {
        id: 'wp-1',
        sourceIndex: 1,
        name: 'A',
        lat: 60,
        lon: 24,
        course: null,
        baseDistanceNm: 0,
        ukc: '',
        fixingMethod: '',
        fixIntervalMin: '',
        distanceOverrideNm: null,
        hidden: false,
      },
    ];
    input.matchedDep = pilotPort('hel', 'Helsinki');
    input.matchedArr = pilotPort('ham', 'Hamburg');
    input.crew = [
      crewMember('Master', 'MASTER'),
      crewMember('Ch.Off', 'CHIEF'),
      crewMember('2nd Off', 'SECOND'),
    ];

    const check = buildPplanFillCheck(input);
    expect(check.percent).toBe(100);
    expect(check.ready).toBe(true);
    expect(check.issues).toContain(
      'Add reporting, bridges, traffic, no-go areas, pilotage, anchorages if this voyage has them',
    );
    expect(check.issues).toContain('Add 3rd Officer if the ship has one');
  });
});
