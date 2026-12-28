import { describe, expect, it } from 'vitest';
import { createDefaultPplanPublications } from '../models/pplan.models';
import type { PplanPilotPort } from '../models/pplan-pilot-library.models';
import {
  pplanIsoWeekEdition,
  pplanPublicationsFillPatch,
  pplanPublicationsForVoyage,
  pplanVoyageSailingBooks,
} from './pplan-publications.util';

function port(partial: Partial<PplanPilotPort> & Pick<PplanPilotPort, 'id' | 'name' | 'book'>): PplanPilotPort {
  return {
    search: partial.name.toLowerCase(),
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

describe('pplan publications for a voyage', () => {
  const hamburg = port({ id: 'ham', name: 'Hamburg', book: 'NP55', lat: 53.55, lon: 10 });
  const kiel = port({ id: 'kiel', name: 'Kiel', book: 'NP18', lat: 54.38, lon: 10.18 });
  const klaipeda = port({ id: 'kla', name: 'Klaipeda', book: 'NP19', lat: 55.66, lon: 21.13 });

  it('uses the ISO week and year', () => {
    expect(pplanIsoWeekEdition(new Date(2026, 11, 23))).toBe('52/2026');
  });

  it('lists North Sea and Baltic books for Hamburg to Klaipeda', () => {
    expect(
      pplanVoyageSailingBooks({
        dep: hamburg,
        arr: klaipeda,
        ports: [hamburg, kiel, klaipeda],
        route: [],
      }),
    ).toEqual(['NP18', 'NP19', 'NP55']);
    const pubs = pplanPublicationsForVoyage({
      dep: hamburg,
      arr: klaipeda,
      ports: [hamburg, kiel, klaipeda],
      route: [{ lat: 54.38, lon: 10.18 }],
    });
    expect(pubs?.admiraltySailingDirections).toBe('e-NP18, e-NP19, e-NP55');
    expect(pubs?.admiraltyListOfLights).toBe('NP75 Vol. B, NP76 Vol. C');
    expect(pubs?.admiraltyListOfRadioSignals).toBe('ALRS 1(1), 2(1), 3(1), 4, 5, 6(1), 6(2)');
    expect(pubs?.navtexAreas).toBe('Selected stations: I, J, L, P, S');
    expect(pubs?.pilotRouteingCharts).toBe('N/A');
  });

  it('replaces the old Pilot Charts placeholder and keeps a saved choice', () => {
    expect(
      pplanPublicationsFillPatch(
        { ...createDefaultPplanPublications(), pilotRouteingCharts: '' },
        { pilotRouteingCharts: 'N/A' },
      ),
    ).toEqual({ pilotRouteingCharts: 'N/A' });
    expect(
      pplanPublicationsFillPatch(
        { ...createDefaultPplanPublications(), pilotRouteingCharts: 'Pilot Charts' },
        { pilotRouteingCharts: 'N/A' },
      ),
    ).toEqual({ pilotRouteingCharts: 'N/A' });
    expect(
      pplanPublicationsFillPatch(
        { ...createDefaultPplanPublications(), pilotRouteingCharts: 'ECDIS current overlay' },
        { pilotRouteingCharts: 'N/A' },
      ),
    ).toEqual({});
  });

  it('replaces blank and leftover 12 fields only', () => {
    const current = {
      ...createDefaultPplanPublications(),
      admiraltySailingDirections: '12',
      admiraltyListOfLights: 'NP76 Vol. C',
    };
    const patch = pplanPublicationsFillPatch(current, {
      admiraltySailingDirections: 'e-NP55',
      admiraltyListOfLights: 'NP75 Vol. B',
    });
    expect(patch).toEqual({ admiraltySailingDirections: 'e-NP55' });
    expect(
      pplanPublicationsFillPatch(
        {
          ...createDefaultPplanPublications(),
          admiraltyListOfRadioSignals: 'Admiralty List of Radio Signals',
        },
        { admiraltyListOfRadioSignals: 'ALRS 1(1), 2(1), 3(1), 4, 5, 6(1), 6(2)' },
      ),
    ).toEqual({
      admiraltyListOfRadioSignals: 'ALRS 1(1), 2(1), 3(1), 4, 5, 6(1), 6(2)',
    });
  });
});
