import { TestBed } from '@angular/core/testing';
import { createEmptyAppData } from '../data/empty-app-data';
import { normalizeEtaLibrary } from '../models/eta.models';
import { calculateEta } from '../utils/eta-calculator.util';
import { AppStateStore } from './app-state.store';
import { EtaStore } from './eta.store';

describe('ETA route points', () => {
  it('creates and reloads a multi-leg route without assigning fuel events', () => {
    const state = TestBed.inject(AppStateStore);
    state.data.set(createEmptyAppData());
    const store = TestBed.inject(EtaStore);
    store.addLeg();

    const library = state.data().etaLibrary;
    for (const draft of [library.draft, normalizeEtaLibrary(library).draft]) {
      expect(draft).not.toHaveProperty('departureFuelRawEvent');
      expect(draft.legs).toHaveLength(2);
      for (const leg of draft.legs) expect(leg).not.toHaveProperty('fuelRawEvent');
    }
  });

  it('loads a saved route with legacy events and extends it without relabelling points', () => {
    const legacy = {
      id: 'old-plan',
      fromPort: 'A',
      toPort: 'B',
      departureDate: '2026-06-01',
      departureTime: '08:00',
      departureFuelRawEvent: 'SBE',
      legs: [
        { distanceNm: 30, speedKnots: 10, toLabel: 'Pilot', fuelRawEvent: 'BOSP' },
        { distanceNm: 20, speedKnots: 10, fuelRawEvent: 'FWE' },
      ],
    };
    const state = TestBed.inject(AppStateStore);
    state.data.set({ ...createEmptyAppData(), etaLibrary: normalizeEtaLibrary({ plans: [legacy] }) });
    const store = TestBed.inject(EtaStore);
    store.loadPlan(legacy.id);
    const loaded = state.data().etaLibrary.draft;
    expect(loaded).toMatchObject({ departureFuelRawEvent: 'SBE', legs: legacy.legs });
    expect(calculateEta(loaded).arrivalLabel).toContain('13:00');

    store.addLeg();
    const legs = state.data().etaLibrary.draft.legs;
    expect(legs.slice(0, 2)).toEqual(loaded.legs);
    expect(legs[2]).not.toHaveProperty('fuelRawEvent');
  });
});
