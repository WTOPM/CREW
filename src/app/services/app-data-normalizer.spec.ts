import {
  normalizeAppData,
  normalizeOutputSettings,
  normalizePortOfCallSettings,
  rescueOrphanCrew,
  rescueOrphanPassengers,
} from './app-data-normalizer';
import { APP_DATA_SCHEMA_VERSION } from '../data/empty-app-data';
import { createEmptyCrewMember } from '../models/crew.models';
import { createEmptyPassenger } from '../models/passenger.models';
import { POC_MAX_ROW_COUNT, POC_MIN_ROW_COUNT } from './port-of-call-coordinates';

describe('normalizeAppData', () => {
  it('produces a complete AppData from empty input', () => {
    const data = normalizeAppData({});
    expect(data.seedVersion).toBe(APP_DATA_SCHEMA_VERSION);
    expect(Array.isArray(data.crew)).toBe(true);
    expect(Array.isArray(data.passengers)).toBe(true);
    expect(Array.isArray(data.ports)).toBe(true);
    expect(Array.isArray(data.ranks)).toBe(true);
    expect(data.ship).toBeTruthy();
    expect(data.ship.mouldedDepth).toBe('');
    expect(data.ship.draftFore).toBe('');
    expect(data.ship.draftAft).toBe('');
    expect(Array.isArray(data.appSnapshots)).toBe(true);
    expect(Array.isArray(data.dgPageArchives)).toBe(true);
    expect(Array.isArray(data.reeferPageArchives)).toBe(true);
  });

  it('migrates legacy maximumPresentDraft into draft fore/aft when new fields are empty', () => {
    const data = normalizeAppData({
      ship: {
        name: 'JUDITH',
        maximumPresentDraft: '9.2',
      } as never,
    });
    expect(data.ship.draftFore).toBe('9.2');
    expect(data.ship.draftAft).toBe('9.2');
    expect((data.ship as { maximumPresentDraft?: string }).maximumPresentDraft).toBeUndefined();
  });

  it('keeps explicit draft fore/aft over legacy maximumPresentDraft', () => {
    const data = normalizeAppData({
      ship: {
        draftFore: '8.5',
        draftAft: '9.0',
        mouldedDepth: '15.1',
        maximumPresentDraft: '9.2',
      } as never,
    });
    expect(data.ship.draftFore).toBe('8.5');
    expect(data.ship.draftAft).toBe('9.0');
    expect(data.ship.mouldedDepth).toBe('15.1');
  });

  it('keeps saved ports exactly (dedupe only, no default injection)', () => {
    const data = normalizeAppData({
      ports: [
        { name: 'HAMBURG', code: 'DEHAM', country: 'GERMANY' },
        { name: 'hamburg', code: '', country: '' }, // duplicate (case-insensitive)
      ] as never,
    });
    const names = data.ports.map((p) => p.name.toLowerCase());
    expect(names.filter((n) => n === 'hamburg')).toHaveLength(1);
  });

  it('does not inject default ports when an empty ports array is saved', () => {
    const data = normalizeAppData({ ports: [] as never });
    expect(data.ports).toEqual([]);
  });

  it('archives orphan crew (not on any list, not archived)', () => {
    const orphan = {
      ...createEmptyCrewMember(),
      onArrivalList: false,
      onDepartureList: false,
      archived: false,
    };
    const data = normalizeAppData({ crew: [orphan] });
    expect(data.crew[0].archived).toBe(true);
  });

  it('derives ranks from crew when ranks are absent', () => {
    const member = { ...createEmptyCrewMember(), rank: 'MASTER', onArrivalList: true };
    const data = normalizeAppData({ crew: [member] });
    expect(data.ranks).toContain('MASTER');
  });

  it('keeps saved ranks list exactly when provided', () => {
    const data = normalizeAppData({ ranks: ['BOSUN'], crew: [] });
    expect(data.ranks).toEqual(['BOSUN']);
  });
});

describe('normalizeOutputSettings', () => {
  it('returns defaults for undefined input', () => {
    const out = normalizeOutputSettings(undefined);
    expect(out.saveToFolder).toBe(false);
    expect(out.savedPaths).toEqual([]);
    expect(out.bySection.home.savedPaths).toEqual([]);
    expect(out.bySection.dg.savedPaths).toEqual([]);
    expect(out.bySection.reefer.savedPaths).toEqual([]);
  });

  it('coerces saveToFolder to a strict boolean', () => {
    expect(normalizeOutputSettings({ saveToFolder: 'yes' as never }).saveToFolder).toBe(false);
    expect(normalizeOutputSettings({ saveToFolder: true }).saveToFolder).toBe(true);
    expect(normalizeOutputSettings({ saveToFolder: true }).bySection.home.saveToFolder).toBe(true);
  });

  it('trims, dedupes and caps savedPaths to 5', () => {
    const out = normalizeOutputSettings({
      savedPaths: [' a ', 'a', 'b', 'c', 'd', 'e', 'f', '   '],
    });
    expect(out.savedPaths).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(out.bySection.home.savedPaths).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('keeps independent path lists per Home / DG / Reefer', () => {
    const out = normalizeOutputSettings({
      bySection: {
        home: { saveToFolder: true, activePath: 'C:\\home', savedPaths: ['C:\\home'] },
        dg: { saveToFolder: false, activePath: 'C:\\dg', savedPaths: ['C:\\dg', 'C:\\dg2'] },
        reefer: { saveToFolder: true, activePath: '', savedPaths: ['C:\\rf'] },
      },
    });
    expect(out.bySection.home.activePath).toBe('C:\\home');
    expect(out.bySection.dg.savedPaths).toEqual(['C:\\dg', 'C:\\dg2']);
    expect(out.bySection.reefer.saveToFolder).toBe(true);
    expect(out.activePath).toBe('C:\\home');
  });
});

describe('normalizePortOfCallSettings', () => {
  it('clamps pdfRowCount within bounds', () => {
    expect(normalizePortOfCallSettings({ pdfRowCount: 9999 }).pdfRowCount).toBe(POC_MAX_ROW_COUNT);
    expect(normalizePortOfCallSettings({ pdfRowCount: -5 }).pdfRowCount).toBe(POC_MIN_ROW_COUNT);
  });

  it('keeps a valid value unchanged', () => {
    expect(normalizePortOfCallSettings({ pdfRowCount: 12 }).pdfRowCount).toBe(12);
  });

  it('normalizes settingsDocId', () => {
    expect(normalizePortOfCallSettings({}).settingsDocId).toBe('portOfCall');
    expect(normalizePortOfCallSettings({ settingsDocId: 'portsOfCall' }).settingsDocId).toBe(
      'portsOfCall',
    );
    expect(normalizePortOfCallSettings({ settingsDocId: 'invalid' as never }).settingsDocId).toBe(
      'portOfCall',
    );
  });
});

describe('rescueOrphanCrew / rescueOrphanPassengers', () => {
  it('archives only orphans, leaving listed/archived members untouched', () => {
    const onList = { ...createEmptyCrewMember(), onArrivalList: true };
    const archived = { ...createEmptyCrewMember(), archived: true };
    const orphan = {
      ...createEmptyCrewMember(),
      onArrivalList: false,
      onDepartureList: false,
      archived: false,
    };

    const [a, b, c] = rescueOrphanCrew([onList, archived, orphan]);
    expect(a.archived).toBe(false);
    expect(b.archived).toBe(true);
    expect(c.archived).toBe(true);
  });

  it('mirrors the same behaviour for passengers', () => {
    const orphan = {
      ...createEmptyPassenger(),
      onArrivalList: false,
      onDepartureList: false,
      archived: false,
    };
    expect(rescueOrphanPassengers([orphan])[0].archived).toBe(true);
  });

  it('preserves Ship Stores HTML overlay CSS boxes, cell styles and values', () => {
    const data = normalizeAppData({
      documentOverlay: {
        shipStores: {
          useStamp: true,
          useSignature: true,
          stampBox: {
            left: '142px',
            top: '812px',
            width: '180px',
            height: '78px',
          },
          signatureBox: {
            left: '155px',
            top: '895px',
            width: '140px',
            height: '32px',
          },
          cellStyles: { 'd-0-0': { fontSize: '8pt' } },
          cellValues: { 'h-port': 'GENOA', _ssMode: 'arrival' },
        },
      },
    } as never);

    const overlay = data.documentOverlay.shipStores;
    expect(overlay.useStamp).toBe(true);
    expect(overlay.useSignature).toBe(true);
    expect(overlay.stampBox).toEqual({
      left: '142px',
      top: '812px',
      width: '180px',
      height: '78px',
    });
    expect(overlay.signatureBox).toEqual({
      left: '155px',
      top: '895px',
      width: '140px',
      height: '32px',
    });
    expect(overlay.cellStyles).toEqual({ 'd-0-0': { fontSize: '8pt' } });
    // Live ship/article keys are stripped; mode / page chrome stay.
    expect(overlay.cellValues).toEqual({ _ssMode: 'arrival' });
  });

  it('cleans legacy Crew Effect 01/02 overlay data on normalize', () => {
    const data = normalizeAppData({
      seedVersion: 17,
      documentOverlay: {
        crewEffect: {
          useStamp: true,
          useSignature: true,
          overlayRotation: 90,
          stampBox: { left: '120px', top: '240px', width: '65px', height: '28px' },
          signatureBox: { left: '0px', top: '0px', width: '55px', height: '12px' },
          crewSignatureBase: { x: 496, y: 640, width: 50, height: 14 },
          crewSignatureByRow: {
            '0': {
              cellLeft: '4px',
              cellTop: '2px',
              cellWidth: '48px',
              cellHeight: '14px',
              offsetX: 5,
            },
            '1': { offsetX: 1, offsetY: 2 },
          },
          cellValues: { 'h-pageNo': '1' },
        },
      } as never,
    });
    const overlay = data.documentOverlay.crewEffect;
    expect('overlayRotation' in overlay).toBe(false);
    expect('crewSignatureBase' in overlay).toBe(false);
    expect(overlay.stampBox).toEqual({
      left: '120px',
      top: '240px',
      width: '65px',
      height: '28px',
    });
    expect(overlay.signatureBox).toBeUndefined();
    expect(overlay.crewSignatureByRow).toEqual({
      '0': {
        cellLeft: '4px',
        cellTop: '2px',
        cellWidth: '48px',
        cellHeight: '14px',
      },
    });
    expect(overlay.cellValues).toEqual({ 'h-pageNo': '1' });
  });

  it('strips frozen voyage/identity cells from Crew Effect 02 overlay', () => {
    const data = normalizeAppData({
      seedVersion: APP_DATA_SCHEMA_VERSION,
      documentOverlay: {
        crewEffect02: {
          useStamp: false,
          useSignature: false,
          cellValues: {
            'h-pageNo': '2',
            'h-port': 'OLD PORT, XX',
            'h-date': '01.01.2020',
            'h-nameOfShip': 'OLD SHIP',
            'h-nationality': 'OLD',
            'footer-date': '01.01.2020',
            'footer-master': 'OLD MASTER',
            _ceMode: 'departure',
            'd-0-1': 'FROZEN NAME',
            'd-0-3': 'NIL',
          },
        },
      } as never,
    });
    expect(data.documentOverlay.crewEffect02.cellValues).toEqual({
      'h-pageNo': '2',
      'd-0-3': 'NIL',
      _ceMode: 'departure',
    });
  });

  it('preserves Port of Call HTML overlay CSS boxes (01 + 02)', () => {
    const stampBox = { left: '112mm', top: '228mm', width: '70mm', height: '27mm' };
    const signatureBox = { left: '112mm', top: '256mm', width: '55mm', height: '12mm' };
    const data = normalizeAppData({
      documentOverlay: {
        portOfCall: {
          useStamp: true,
          useSignature: true,
          stampBox,
          signatureBox,
          rowsPerPage: 12,
          cellValues: { 'h-0-0': 'TEST' },
        },
        portsOfCall: {
          useStamp: true,
          useSignature: false,
          stampBox,
          rowsPerPage: 10,
        },
      },
    } as never);

    expect(data.documentOverlay.portOfCall.useStamp).toBe(true);
    expect(data.documentOverlay.portOfCall.stampBox).toEqual(stampBox);
    expect(data.documentOverlay.portOfCall.signatureBox).toEqual(signatureBox);
    expect(data.documentOverlay.portOfCall.cellValues).toEqual({});
    expect(data.documentOverlay.portsOfCall.useStamp).toBe(true);
    expect(data.documentOverlay.portsOfCall.stampBox).toEqual(stampBox);
    expect(data.documentOverlay.portsOfCall.rowsPerPage).toBe(10);
  });

  it('preserves HTML list overlay cellValues (AA/Aa text overrides)', () => {
    const data = normalizeAppData({
      documentOverlay: {
        crewList: {
          listType: 'type1Passport',
          byType: {
            type1Passport: {
              useStamp: false,
              useSignature: false,
              cellValues: { '0-name': 'HONCHAR, Yurii', '0-0': 'Master' },
            },
          },
        },
        pax: {
          useStamp: false,
          useSignature: false,
          cellValues: { '1-name': 'Smith, John' },
        },
      },
    } as never);

    expect(data.documentOverlay.crewList.byType.type1Passport?.cellValues).toEqual({
      '0-name': 'HONCHAR, Yurii',
      '0-0': 'Master',
    });
    expect(data.documentOverlay.pax.cellValues).toEqual({ '1-name': 'Smith, John' });
  });

  it('keeps working ETA stored on a program-state snapshot', () => {
    const empty = normalizeAppData({});
    const data = normalizeAppData({
      appSnapshots: [
        {
          id: 'snap-1',
          label: 'Alger · Voy 99',
          savedAt: '2026-05-30T00:00:00.000Z',
          portName: 'Alger',
          voyageNumber: '99',
          arrivalDate: '2026-05-30',
          data: empty,
          eta: {
            draft: { ...empty.etaLibrary.draft, fromPort: 'Alger', toPort: 'La Spezia' },
            importedRoute: null,
          },
        },
        {
          id: 'snap-old',
          label: 'Old state',
          savedAt: '2026-04-01T00:00:00.000Z',
          portName: '',
          voyageNumber: '',
          arrivalDate: '',
          data: empty,
        },
      ],
    });

    expect(data.appSnapshots[0]?.eta?.draft.toPort).toBe('La Spezia');
    expect(data.appSnapshots[1]?.eta).toBeNull();
  });
});
