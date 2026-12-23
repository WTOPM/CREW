import { TestBed } from '@angular/core/testing';
import { createEmptyAppData } from '../data/empty-app-data';
import { PPLAN_PASSAGE_CAPS } from '../models/pplan.models';
import { AppStateStore } from './app-state.store';
import { PplanStore } from './pplan.store';

describe('PplanStore passage / catalogs', () => {
  let store: PplanStore;
  let state: AppStateStore;

  beforeEach(() => {
    state = TestBed.inject(AppStateStore);
    state.data.set(createEmptyAppData());
    store = TestBed.inject(PplanStore);
  });

  it('addPassageRow respects Word cap', () => {
    for (let i = 0; i < PPLAN_PASSAGE_CAPS.bridges; i++) {
      expect(store.addPassageRow('bridges', 'silent')).toBe(true);
    }
    expect(store.addPassageRow('bridges', 'silent')).toBe(false);
    expect(state.data().pplanLibrary.draft.passage.bridges).toHaveLength(
      PPLAN_PASSAGE_CAPS.bridges,
    );
  });

  it('updatePassageRow patches a voyage row', () => {
    store.addPassageRow('bridges', 'silent');
    store.updatePassageRow('bridges', 0, { name: 'Köhlbrand', verticalClearance: '53' }, 'silent');
    const row = state.data().pplanLibrary.draft.passage.bridges[0];
    expect(row.name).toBe('Köhlbrand');
    expect(row.verticalClearance).toBe('53');
  });

  it('removePassageRow deletes by index', () => {
    store.addPassageRow('traffic', 'silent');
    store.addPassageRow('traffic', 'silent');
    store.updatePassageRow('traffic', 0, { area: 'A' }, 'silent');
    store.updatePassageRow('traffic', 1, { area: 'B' }, 'silent');
    store.removePassageRow('traffic', 0, 'silent');
    expect(state.data().pplanLibrary.draft.passage.traffic).toHaveLength(1);
    expect(state.data().pplanLibrary.draft.passage.traffic[0].area).toBe('B');
  });

  it('addCatalogItem stores nearPort and apply fills voyage', () => {
    const item = store.addCatalogItem(
      'bridges',
      {
        name: 'Erasmusbrug',
        position: 'Rotterdam',
        verticalClearance: '46',
        horizontalClearance: '280',
        nearPort: 'Rotterdam',
      },
      'silent',
    );
    expect(state.data().pplanLibrary.catalogs.bridges).toHaveLength(1);
    expect(state.data().pplanLibrary.catalogs.bridges[0].nearPort).toBe('Rotterdam');

    expect(store.applyCatalogItemToPassage('bridges', item.id, 'silent')).toBe(true);
    const voyage = state.data().pplanLibrary.draft.passage.bridges[0];
    expect(voyage.name).toBe('Erasmusbrug');
    expect(voyage.verticalClearance).toBe('46');
    expect('nearPort' in voyage).toBe(false);
  });

  it('applyCatalogItemToPassage fails at cap', () => {
    const item = store.addCatalogItem('reporting', { stationName: 'VTS' }, 'silent');
    for (let i = 0; i < PPLAN_PASSAGE_CAPS.reporting; i++) {
      store.addPassageRow('reporting', 'silent');
    }
    expect(store.applyCatalogItemToPassage('reporting', item.id, 'silent')).toBe(false);
  });

  it('savePassageRowToCatalog copies voyage row with nearPort', () => {
    store.addPassageRow('anchorages', 'silent');
    store.updatePassageRow(
      'anchorages',
      0,
      { name: 'Outer Roads', position: '53°N' },
      'silent',
    );
    const saved = store.savePassageRowToCatalog('anchorages', 0, 'Bremerhaven', 'silent');
    expect(saved).not.toBeNull();
    expect(state.data().pplanLibrary.catalogs.anchorages).toHaveLength(1);
    expect(state.data().pplanLibrary.catalogs.anchorages[0].nearPort).toBe('Bremerhaven');
    expect(state.data().pplanLibrary.catalogs.anchorages[0].name).toBe('Outer Roads');
  });

  it('updateMinBridgeClearance patches passage footnote', () => {
    store.updateMinBridgeClearance('11.2', 'silent');
    expect(state.data().pplanLibrary.draft.passage.minBridgeVerticalClearanceM).toBe('11.2');
  });

  it('removeCatalogItem deletes by id', () => {
    const a = store.addCatalogItem('noGo', { area: 'Shoal', nearPort: 'X' }, 'silent');
    store.addCatalogItem('noGo', { area: 'Wreck', nearPort: 'Y' }, 'silent');
    store.removeCatalogItem('noGo', a.id, 'silent');
    expect(state.data().pplanLibrary.catalogs.noGo).toHaveLength(1);
    expect(state.data().pplanLibrary.catalogs.noGo[0].area).toBe('Wreck');
  });

  it('applyMacs3ConditionSummary fills UKC + bunkers loading', () => {
    store.applyMacs3ConditionSummary(
      {
        vesselName: 'Judith',
        voyageNo: '146',
        currentPol: 'DEEGB',
        nextPod: 'LVBCT',
        densitySeawater: '1.0080',
        draftForeM: '7.84',
        draftMidM: '8.01',
        draftAftM: '8.18',
        trimM: '-0.34',
        gmCorrectedM: '1.69',
        freshWaterT: '68',
        heavyFuelT: '420',
        lubricOilT: '49',
        marineDieselT: '45',
        ballastWaterT: '3816',
        containerMt: '9592',
        teu: '1140',
        containerCount: '701',
        deadweightT: '14336',
        lightShipT: '7245',
        displacementT: '21581',
        bunkersMt: '514',
      },
      'silent',
    );
    const draft = state.data().pplanLibrary.draft;
    expect(draft.ukc.draftFwdM).toBe('7.84');
    expect(draft.ukc.draftAftM).toBe('8.18');
    expect(draft.ukc.displacementT).toBe('21581');
    expect(draft.ukc.densityDep).toBe('1.0080');
    expect(draft.densityFrom).toBe('1.0080');
    expect(draft.loading.bunkersMt).toBe('514');
    expect(draft.loading.gmCorrectedM).toBe('1.69');
    expect(draft.loading.cargoMt).toBe('9592');
    expect(draft.loading.ballastWaterT).toBe('3816');
    expect(draft.loading.freshWaterT).toBe('68');
  });

  it('keeps current draught when Condition Summary import is declined', () => {
    store.updateUkc({ draftFwdM: '7.4', draftAftM: '7.9' }, 'silent');
    store.applyMacs3ConditionSummary(
      {
        vesselName: 'Judith',
        voyageNo: '147',
        currentPol: 'DEEGH',
        nextPod: 'LTCTK',
        densitySeawater: '1.0000',
        draftForeM: '8.47',
        draftMidM: '8.62',
        draftAftM: '8.78',
        trimM: '-0.30',
        gmCorrectedM: '1.56',
        freshWaterT: '71',
        heavyFuelT: '666',
        lubricOilT: '49',
        marineDieselT: '39',
        ballastWaterT: '3661',
        containerMt: '11435',
        teu: '1107',
        containerCount: '659',
        deadweightT: '16268',
        lightShipT: '7245',
        displacementT: '23513',
        bunkersMt: '754',
      },
      'silent',
      { keepDrafts: true },
    );
    const draft = state.data().pplanLibrary.draft;
    expect(draft.ukc.draftFwdM).toBe('7.4');
    expect(draft.ukc.draftAftM).toBe('7.9');
    expect(draft.ukc.displacementT).toBe('23513');
    expect(draft.loading.bunkersMt).toBe('754');
    expect(draft.loading.cargoMt).toBe('11435');
  });

  it('changing FWD or AFT updates mid draft immediately', () => {
    store.updateDraftEnds({ draftFwdM: '8.5', draftAftM: '8.8' }, 'silent');
    expect(state.data().pplanLibrary.draft.loading.draftMidM).toBe('8.65');
    store.updateDraftEnds({ draftFwdM: '8.4' }, 'silent');
    expect(state.data().pplanLibrary.draft.ukc.draftFwdM).toBe('8.4');
    expect(state.data().pplanLibrary.draft.loading.draftMidM).toBe('8.6');
  });

  it('new voyage plan clears condition and keeps passage rows', () => {
    store.updateUkc({ draftFwdM: '7.4', displacementT: '23513' }, 'silent');
    store.addPassageRow('bridges', 'silent');
    store.updatePassageRow('bridges', 0, { name: 'Köhlbrandbrücke' }, 'silent');
    store.startNewVoyagePlan('silent');
    const draft = state.data().pplanLibrary.draft;
    expect(draft.ukc.draftFwdM).toBe('');
    expect(draft.ukc.displacementT).toBe('');
    expect(draft.passage.bridges[0]?.name).toBe('Köhlbrandbrücke');
  });

  it('recalcBunkerReserve writes the active HS column', () => {
    state.data.update((d) => ({
      ...d,
      shipSpeeds: d.shipSpeeds.map((row) => {
        if (row.id === 'halfAhead') return { ...row, rpm: '75', speedKn: '12', foMtH: '0.77' };
        if (row.id === 'fullAhead') return { ...row, rpm: '100', speedKn: '18', foMtH: '1.35' };
        return row;
      }),
      etaLibrary: {
        ...d.etaLibrary,
        draft: {
          ...d.etaLibrary.draft,
          legs: [
            {
              id: 'l1',
              distanceNm: 180,
              speedKnots: 15,
              toLabel: '',
              etaUtcOffsetHours: null,
              toGps: null,
              fuelRawEvent: '',
            },
          ],
        },
      },
    }));
    expect(store.recalcBunkerReserve('silent')).toBe(true);
    const b = state.data().pplanLibrary.draft.bunkerReserve;
    expect(b.requiredHs).toBe('13');
    expect(b.reserveHs).toBe('76');
    expect(b.requiredLs).toBe('');
  });

  it('saves one P.PLAN archive per snapshot and loads plan without changing ship', () => {
    state.data.update((d) => ({
      ...d,
      ship: { ...d.ship, name: 'HANNA', portOfCall: 'Alger', voyageNumber: '99' },
      appSnapshots: [
        {
          id: 'snap-1',
          label: 'Alger · Voy 99',
          savedAt: '2026-09-13T00:00:00.000Z',
          portName: 'Alger',
          voyageNumber: '99',
          arrivalDate: '2026-05-30',
          data: {} as never,
        },
      ],
    }));
    store.updateDraft({ densityFrom: '1.010' }, 'silent');
    const saved = store.saveArchiveForSnapshot('snap-1', 'silent');
    expect(saved?.snapshotId).toBe('snap-1');
    store.updateDraft({ densityFrom: '1.025' }, 'silent');
    state.data.update((d) => ({ ...d, ship: { ...d.ship, portOfCall: 'Kiel' } }));
    expect(store.loadArchive(saved!.id, 'silent')).toBe(true);
    expect(state.data().pplanLibrary.draft.densityFrom).toBe('1.010');
    expect(state.data().ship.portOfCall).toBe('Kiel');
    store.saveArchiveForSnapshot('snap-1', 'silent');
    expect(state.data().pplanLibrary.archives).toHaveLength(1);
  });

  it('applyTotalTide fills Arr UKC from matching next port and Sea 0', () => {
    state.data.update((d) => ({
      ...d,
      ship: { ...d.ship, nextPortOfCall: 'Hamburg' },
      etaLibrary: {
        ...d.etaLibrary,
        draft: {
          ...d.etaLibrary.draft,
          arrivalDate: '2026-12-21',
          arrivalTime: '12:00',
        },
      },
    }));
    store.applyTotalTide(
      {
        station: '1445 Hamburg, Harburg Schleuse',
        sourceHwLw: '',
        sourceHourly: 'Table2.pdf',
        days: [],
        hourly: [
          { date: '21.12.2026', time: '12:00', heightM: '3.7' },
          { date: '21.12.2026', time: '13:00', heightM: '4.2' },
        ],
      },
      'hourly',
      'silent',
    );
    const draft = state.data().pplanLibrary.draft;
    expect(draft.ukc.legs.arr.tideHeightM).toBe('3.7');
    expect(draft.ukc.legs.dep.tideHeightM).toBe('');
    expect(draft.ukc.legs.sea.tideHeightM).toBe('0');
    expect(draft.tide.station).toContain('Hamburg');
    expect(draft.tideDep.station).toBe('');
  });

  it('applyTotalTide keeps departure and arrival tables apart', () => {
    state.data.update((d) => ({
      ...d,
      ship: { ...d.ship, portOfCall: 'Kiel', nextPortOfCall: 'Hamburg' },
      etaLibrary: {
        ...d.etaLibrary,
        draft: {
          ...d.etaLibrary.draft,
          departureDate: '2026-12-20',
          departureTime: '08:00',
          arrivalDate: '2026-12-21',
          arrivalTime: '12:00',
        },
      },
    }));
    store.applyTotalTide(
      {
        station: 'Helgoland',
        sourceHwLw: '',
        sourceHourly: 'other.pdf',
        days: [],
        hourly: [{ date: '21.12.2026', time: '12:00', heightM: '1.1' }],
      },
      'hourly',
      'silent',
    );
    expect(state.data().pplanLibrary.draft.tide.station).toBe('');
    expect(state.data().pplanLibrary.draft.ukc.legs.arr.tideHeightM).toBe('');

    store.applyTotalTide(
      {
        station: 'Kiel',
        sourceHwLw: '',
        sourceHourly: 'kiel.pdf',
        days: [],
        hourly: [{ date: '20.12.2026', time: '08:00', heightM: '0.4' }],
      },
      'hourly',
      'silent',
    );
    store.applyTotalTide(
      {
        station: '1445 Hamburg, Harburg Schleuse',
        sourceHwLw: '',
        sourceHourly: 'hamburg.pdf',
        days: [],
        hourly: [{ date: '21.12.2026', time: '12:00', heightM: '3.7' }],
      },
      'hourly',
      'silent',
    );
    const draft = state.data().pplanLibrary.draft;
    expect(draft.tideDep.station).toBe('Kiel');
    expect(draft.tide.station).toContain('Hamburg');
    expect(draft.ukc.legs.dep.tideHeightM).toBe('0.4');
    expect(draft.ukc.legs.arr.tideHeightM).toBe('3.7');
  });

  it('drops a tide table only onto the chosen port side', () => {
    state.data.update((d) => ({
      ...d,
      ship: { ...d.ship, portOfCall: 'Kiel', nextPortOfCall: 'Hamburg' },
    }));
    const rejected = store.applyTotalTide(
      {
        station: 'Kiel',
        sourceHwLw: '',
        sourceHourly: 'kiel.pdf',
        days: [],
        hourly: [{ date: '20.12.2026', time: '08:00', heightM: '0.4' }],
      },
      'hourly',
      'silent',
      'arr',
    );
    expect(rejected.applied).toBe('none');
    expect(rejected.matchedOther).toBe(true);
    expect(state.data().pplanLibrary.draft.tideDep.station).toBe('');
  });

  it('markMissingTideTables treats an empty side as no tide table', () => {
    store.markMissingTideTables('silent');
    const draft = state.data().pplanLibrary.draft;
    expect(draft.depNoTideTable).toBe(true);
    expect(draft.arrNoTideTable).toBe(true);
    expect(draft.ukc.legs.dep.tideHeightM).toBe('0');
    expect(draft.ukc.legs.arr.tideHeightM).toBe('0');
    expect(draft.tide.days).toEqual([]);
  });

  it('setNoTideTable writes 0 and does not invent a schedule', () => {
    store.setNoTideTable('arr', true, 'silent');
    const draft = state.data().pplanLibrary.draft;
    expect(draft.arrNoTideTable).toBe(true);
    expect(draft.ukc.legs.arr.tideHeightM).toBe('0');
    expect(draft.tide.days).toEqual([]);
    expect(draft.tideTablesSourceName).toContain('Arr: no tide table');
  });

  it('updatePublications patches one field and keeps the rest', () => {
    store.updatePublications({ admiraltySailingDirections: 'NP18' }, 'silent');
    store.updatePublications({ navtexAreas: 'I' }, 'silent');
    const pubs = state.data().pplanLibrary.vessel.publications;
    expect(pubs.admiraltySailingDirections).toBe('NP18');
    expect(pubs.navtexAreas).toBe('I');
  });
});
