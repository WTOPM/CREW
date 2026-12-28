import { TestBed } from '@angular/core/testing';
import { createEmptyAppData } from '../data/empty-app-data';
import { PPLAN_PASSAGE_CAPS } from '../models/pplan.models';
import {
  estimatePplanRollPeriod,
  formatPplanRollPeriodS,
} from '../utils/pplan-roll-period.util';
import { pplanEstimatedRollAmplitudeText } from '../utils/pplan-roll-amplitude.util';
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
    expect(draft.loading.heavyFuelT).toBe('420');
    expect(draft.bunkerReserve.activeFuel).toBe('ls');
    expect(draft.bunkerReserve.robLs).toBe('420');
    expect(draft.bunkerReserve.robHs).toBe('');
  });

  it('fills the §1.5 roll period when Condition Summary is loaded', () => {
    store.updateVessel({ breadthM: '25.19', lbpM: '160.70' }, 'silent');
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
    const expected = formatPplanRollPeriodS(
      estimatePplanRollPeriod({
        gmM: '1.69',
        breadthM: '25.19',
        lbpM: '160.70',
        draftMidM: '8.01',
        draftFwdM: '7.84',
        draftAftM: '8.18',
      }).periodS!,
    );
    const loading = state.data().pplanLibrary.draft.loading;
    expect(loading.rollingPeriodS).toBe(expected);
    expect(loading.rollingPeriodAuto).toBe(true);
    expect(loading.rollingAmplitudeDeg).toBe(pplanEstimatedRollAmplitudeText(expected));
    expect(loading.rollingAmplitudeAuto).toBe(true);

    store.updateLoading({ rollingPeriodS: '14.0' }, 'silent');
    store.updateLoading({ gmCorrectedM: '1.20' }, 'silent');
    expect(state.data().pplanLibrary.draft.loading.rollingPeriodS).toBe('14.0');
    expect(state.data().pplanLibrary.draft.loading.rollingPeriodAuto).toBe(false);
    expect(state.data().pplanLibrary.draft.loading.rollingAmplitudeDeg).toBe(
      pplanEstimatedRollAmplitudeText('14.0'),
    );

    store.updateLoading({ rollingAmplitudeDeg: '4.0' }, 'silent');
    store.updateLoading({ rollingPeriodS: '16.0' }, 'silent');
    expect(state.data().pplanLibrary.draft.loading.rollingAmplitudeDeg).toBe('4.0');
    expect(state.data().pplanLibrary.draft.loading.rollingAmplitudeAuto).toBe(false);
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

  it('copies a saved plan as a new voyage and clears condition and tides', () => {
    state.data.update((d) => ({
      ...d,
      ship: { ...d.ship, voyageNumber: '112', portOfCall: 'HAMBURG', nextPortOfCall: 'BREMERHAVEN' },
      appSnapshots: [
        {
          id: 'snap-1',
          label: 'Hamburg',
          savedAt: '2026-09-01T00:00:00.000Z',
          portName: 'HAMBURG',
          voyageNumber: '111',
          arrivalDate: '2026-09-10',
          data: {} as never,
        },
      ],
    }));
    store.updateUkc({ draftFwdM: '7.4', displacementT: '23513', densityDep: '1.008', densitySea: '1.025' }, 'silent');
    store.updateDraft({ densityFrom: '1.008', planFolderName: '111 HAMBURG-BREMERHAVEN' }, 'silent');
    store.updateBunkerReserve({ passageKind: 'coastal' }, 'silent');
    store.updateUkcLeg('dep', { chartDepthM: '12.4', tideHeightM: '1.1' }, 'silent');
    store.addPassageRow('reporting', 'silent');
    store.updatePassageRow('reporting', 0, { stationName: 'Elbe' }, 'silent');
    store.updateDraft({
      approvalCrewIds: {
        prepared: '',
        master: '',
        chiefOfficer: 'co-1',
        secondOfficer: '',
        thirdOfficer: '',
      },
    }, 'silent');
    const saved = store.saveArchiveForSnapshot('snap-1', 'silent');
    store.updateDraft({ planFolderName: '112 HAMBURG-BREMERHAVEN' }, 'silent');
    state.data.update((d) => ({
      ...d,
      etaLibrary: {
        ...d.etaLibrary,
        draft: { ...d.etaLibrary.draft, fromPort: 'HAMBURG', toPort: 'BREMERHAVEN' },
      },
    }));
    expect(store.copyArchiveAsNew(saved!.id, 'silent')).toBe(true);
    const draft = state.data().pplanLibrary.draft;
    expect(draft.ukc.draftFwdM).toBe('');
    expect(draft.ukc.displacementT).toBe('');
    expect(draft.conditionSummarySourceName).toBe('');
    expect(draft.tide.hourly).toEqual([]);
    expect(draft.ukc.legs.dep.tideHeightM).toBe('');
    expect(draft.ukc.legs.dep.chartDepthM).toBe('12.4');
    expect(draft.ukc.densityDep).toBe('1.008');
    expect(draft.ukc.densitySea).toBe('1.025');
    expect(draft.densityFrom).toBe('1.008');
    expect(draft.bunkerReserve.passageKind).toBe('coastal');
    expect(draft.planFolderName).toBe('112 HAMBURG-BREMERHAVEN');
    expect(draft.passage.reporting[0]?.stationName).toBe('Elbe');
    expect(draft.approvalCrewIds.chiefOfficer).toBe('co-1');
    expect(state.data().ship.voyageNumber).toBe('112');
    expect(state.data().etaLibrary.draft.toPort).toBe('BREMERHAVEN');
  });

  it('fills §1.11 with SMS ECP references until a line is edited', () => {
    store.syncContingencyFromPlan('silent');
    expect(state.data().pplanLibrary.draft.contingencyLines[0]).toBe(
      'Company SMS: ECP Emergency Contingency Plan, Rev. 11, Reference ISM 8',
    );
    store.updateContingencyLine(0, 'Abort before the lock', 'silent');
    store.syncContingencyFromPlan('silent');
    expect(state.data().pplanLibrary.draft.contingencyLines[0]).toBe('Abort before the lock');
    store.fillContingencyFromPlan('silent');
    expect(state.data().pplanLibrary.draft.contingencyLines[0]).toBe(
      'Company SMS: ECP Emergency Contingency Plan, Rev. 11, Reference ISM 8',
    );
  });

  it('saves a Pilot Charts choice so later plans keep it', () => {
    store.savePilotChartOption('ECDIS current overlay', 'silent');
    const lib = state.data().pplanLibrary;
    expect(lib.vessel.publications.pilotRouteingCharts).toBe('ECDIS current overlay');
    expect(lib.pilotRouteingChartOptions).toEqual(['N/A', 'ECDIS current overlay']);
    store.removePilotChartOption('ECDIS current overlay', 'silent');
    expect(state.data().pplanLibrary.vessel.publications.pilotRouteingCharts).toBe('N/A');
    expect(state.data().pplanLibrary.pilotRouteingChartOptions).toEqual(['N/A']);
  });

  it('selects a §1.12 zone and keeps a saved custom zone', () => {
    expect(store.addEnvironmentalRow('silent')).toBe(true);
    store.selectEnvironmentalZone(0, 'sa-baltic', 'silent');
    store.saveEnvironmentalZone(
      { name: 'Local approach', annexI: false, annexV: true, annexVI: false },
      'silent',
    );
    const lib = state.data().pplanLibrary;
    expect(lib.draft.environmental.rows[0]).toMatchObject({
      zoneId: 'sa-baltic',
      name: 'The Baltic Sea area',
      annexI: true,
      annexV: true,
      annexVI: true,
      enterAt: '',
    });
    expect(lib.environmentalZones.some((zone) => zone.name === 'Local approach')).toBe(true);
  });

  it('saves a §1.20 choice and writes it on the voyage line', () => {
    store.updateBerthValue('garbage', 'Port reception facility', 'silent');
    store.saveBerthOption('garbage', 'Port reception facility', 'silent');
    const lib = state.data().pplanLibrary;
    expect(lib.draft.berthPrecautions.garbage).toBe('Port reception facility');
    expect(lib.berthOptionLists.garbage).toEqual(['N/A', 'Port reception facility']);
    expect(lib.draft.berthPrecautions.watch).toBe('N/A');
  });

  it('keeps a person signature layout after a new voyage plan', () => {
    store.saveCrewSignatureLayout(
      'master-1',
      'plan',
      'master',
      { heightMm: 22, offsetXMm: 1, offsetYMm: -1 },
      'silent',
    );
    store.startNewVoyagePlan('silent');
    expect(state.data().pplanLibrary.signatureLayoutsByCrewId['master-1']?.plan.master).toEqual({
      heightMm: 22,
      offsetXMm: 1,
      offsetYMm: -1,
    });
    expect(state.data().pplanLibrary.draft.approvalSignatureLayouts.master.heightMm).toBe(7);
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

  it('moves an unused bunker table from High Sulphur to Low Sulphur', () => {
    store.updateBunkerReserve({ activeFuel: 'hs' }, 'silent');
    store.updateLoading({ heavyFuelT: '666' }, 'silent');
    store.adoptLowSulphurDefaultIfBunkerEmpty('silent');
    store.syncBunkerRobFromCondition('silent');
    const bunker = state.data().pplanLibrary.draft.bunkerReserve;
    expect(bunker.activeFuel).toBe('ls');
    expect(bunker.robLs).toBe('666');
    expect(bunker.robHs).toBe('');
  });

  it('recalcBunkerReserve writes the active LS column', () => {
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
    expect(b.requiredLs).toBe('13');
    expect(b.reserveLs).toBe('76');
    expect(b.requiredHs).toBe('');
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
