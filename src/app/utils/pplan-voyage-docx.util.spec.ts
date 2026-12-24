import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createEmptyAppData } from '../data/empty-app-data';
import { createEmptyCrewMember } from '../models/crew.models';
import { createEtaLeg } from '../models/eta.models';
import { etaPlanArrivalLocal } from './eta-calculator.util';
import {
  buildPplanVoyageWaypointWrites,
  fillPplanVoyagePlanDocx,
  PPLAN_VOYAGE_WP_MAX_ROWS,
  setWordFormCheckboxOccurrence,
  setWordFormTextOccurrence,
} from './pplan-voyage-docx.util';
import { pplanIsoWeekEdition } from './pplan-publications.util';

describe('setWordFormTextOccurrence', () => {
  const sample = `
    <w:name w:val="Text5"/><w:fldChar w:fldCharType="separate"/><w:t> </w:t><w:fldChar w:fldCharType="end"/>
    <w:name w:val="Text7"/><w:fldChar w:fldCharType="separate"/><w:t>a</w:t><w:fldChar w:fldCharType="end"/>
    <w:name w:val="Text7"/><w:fldChar w:fldCharType="separate"/><w:t>b</w:t><w:fldChar w:fldCharType="end"/>
  `;

  it('replaces the Nth named FORMTEXT result', () => {
    const once = setWordFormTextOccurrence(sample, 'Text5', 0, 'HANNA');
    expect(once).toContain('>HANNA</w:t>');
    const second = setWordFormTextOccurrence(sample, 'Text7', 1, '+2');
    expect(second).toContain('>a</w:t>');
    expect(second).toContain('>+2</w:t>');
  });
});

describe('buildPplanVoyageWaypointWrites', () => {
  it('writes FROM/TO and maps CSV columns including DTG remaining', () => {
    const result = buildPplanVoyageWaypointWrites(
      [
        {
          index: 1,
          lat: 56.15,
          lon: 10.22,
          course: 333.3,
          distanceNm: 0.473,
          ttlDistNm: 0,
          distanceToGoNm: 10,
        },
        {
          index: 2,
          lat: 56.16,
          lon: 10.23,
          course: 90,
          distanceNm: 1.4,
          ttlDistNm: 0.473,
          distanceToGoNm: 9.527,
        },
        {
          index: 3,
          lat: 56.2,
          lon: 10.3,
          course: null,
          distanceNm: 0,
          ttlDistNm: 10,
          distanceToGoNm: 0,
        },
      ],
      'Aarhus',
      'Kiel',
    );

    expect(result.written).toBe(3);
    expect(result.truncated).toBe(false);
    expect(result.writes.find((w) => w.name === 'Text132')?.value).toBe('Aarhus');
    expect(result.writes.find((w) => w.name === 'Text133')?.value).toBe('Kiel');

    const wp1No = result.writes.find((w) => w.name === 'Text134' && w.occ === 0);
    const wp1Course = result.writes.find((w) => w.name === 'Text137' && w.occ === 0);
    const wp1Dist = result.writes.find((w) => w.name === 'Text138' && w.occ === 0);
    const wp1Dtg = result.writes.find((w) => w.name === 'Text139' && w.occ === 0);
    expect(wp1No?.value).toBe('1');
    expect(wp1Course?.value).toBe('333.3');
    expect(wp1Dist?.value).toBe('0.473');
    expect(wp1Dtg?.value).toBe('10');

    const lastDtg = result.writes.find((w) => w.name === 'Text139' && w.occ === 2);
    expect(lastDtg?.value).toBe('0');

    const lat0 = result.writes.find((w) => w.name === 'Text135' && w.occ === 0);
    expect(lat0?.value).toMatch(/N$/);
  });

  it('truncates to Word max rows', () => {
    const points = Array.from({ length: PPLAN_VOYAGE_WP_MAX_ROWS + 5 }, (_, i) => ({
      index: i + 1,
      name: `WP${i + 1}`,
      lat: 56,
      lon: 10,
      course: 0,
      distanceNm: 1,
      ttlDistNm: i,
    }));
    const result = buildPplanVoyageWaypointWrites(points, 'A', 'B');
    expect(result.written).toBe(PPLAN_VOYAGE_WP_MAX_ROWS);
    expect(result.truncated).toBe(true);
  });

  it('fills §1.25 fields in the real Voyage Plan template', async () => {
    const templatePath = resolve(
      process.cwd(),
      'public/templates/pplan/2M-0101_Voyage_Plan.docx',
    );
    const template = new Uint8Array(readFileSync(templatePath));
    const data = createEmptyAppData();
    data.ship.portOfCall = 'Aarhus';
    data.ship.nextPortOfCall = 'Kiel';
    data.pplanLibrary.draft.loading.bunkersMt = '514';
    data.etaLibrary.importedRoute = {
      sourceName: '2.csv',
      importedAt: new Date().toISOString(),
      routeFolder: '',
      routeNo: '',
      routeName: '',
      points: [
        {
          index: 1,
          name: 'berth',
          lat: 56.15,
          lon: 10.22,
          course: 333.3,
          distanceNm: 0.5,
          ttlDistNm: 0,
        },
        {
          index: 2,
          name: 'BUGHT',
          lat: 56.16,
          lon: 10.23,
          course: 90,
          distanceNm: 1.4,
          ttlDistNm: 0.5,
        },
      ],
      bindings: [],
    };

    const out = await fillPplanVoyagePlanDocx(template, data);
    expect(out.byteLength).toBeGreaterThan(1000);

    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(out);
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml).toContain('>Aarhus</w:t>');
    expect(xml).toContain('>Kiel</w:t>');
    expect(xml).toContain('>333.3</w:t>');
    expect(xml).toContain('>514</w:t>');
    data.pplanLibrary.vessel.breadthM = '25.19';
    data.pplanLibrary.vessel.lbpM = '160.70';
    data.pplanLibrary.draft.loading.gmCorrectedM = '1.5';
    data.pplanLibrary.draft.loading.draftMidM = '8';
    const rolled = await fillPplanVoyagePlanDocx(template, data);
    const rolledZip = await JSZip.loadAsync(rolled);
    const rolledXml = await rolledZip.file('word/document.xml')!.async('string');
    expect(rolledXml).toContain('>15.5</w:t>');
    expect(rolledXml).toContain('>1.5</w:t>');
    expect(rolledXml).toContain('>5.9</w:t>');
    expect(xml).toContain('MARSEC 1 — normal security, routine protective measures');
  });

  it('writes publication names, §1.19 Yes and the current NtM week', async () => {
    const templatePath = resolve(
      process.cwd(),
      'public/templates/pplan/2M-0101_Voyage_Plan.docx',
    );
    const template = new Uint8Array(readFileSync(templatePath));
    const data = createEmptyAppData();
    data.pplanLibrary.vessel.publications.admiraltySailingDirections = 'e-NP18, e-NP19, e-NP55';
    data.pplanLibrary.vessel.publications.admiraltyListOfLights = 'NP75 Vol. B, NP76 Vol. C';
    data.pplanLibrary.vessel.publications.admiraltyListOfRadioSignals =
      'Admiralty List of Radio Signals';
    data.pplanLibrary.vessel.publications.admiraltyTideTables = 'Admiralty TotalTide';
    data.pplanLibrary.vessel.publications.pilotRouteingCharts = 'Pilot Charts';
    const out = await fillPplanVoyagePlanDocx(template, data);
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(out);
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml).toContain('>e-NP18, e-NP19, e-NP55</w:t>');
    expect(xml).toContain('>NP75 Vol. B, NP76 Vol. C</w:t>');
    expect(xml).toContain('>Admiralty List of Radio Signals</w:t>');
    expect(xml).toContain('>Admiralty TotalTide</w:t>');
    expect(xml).toContain('>Pilot Charts</w:t>');
    expect(xml).toContain(`>${pplanIsoWeekEdition()}</w:t>`);
    const checked = setWordFormCheckboxOccurrence(xml, 'Kontrollkästchen3', 0, true);
    expect(xml).toBe(checked);
    expect(xml).toContain('<w:name w:val="Kontrollkästchen4"/><w:enabled/><w:calcOnExit w:val="0"/><w:checkBox><w:sizeAuto/><w:checked w:val="1"/></w:checkBox>');
  });

  it('writes calculated ETA date and time, not the unused 12:00 clock', async () => {
    const templatePath = resolve(
      process.cwd(),
      'public/templates/pplan/2M-0101_Voyage_Plan.docx',
    );
    const template = new Uint8Array(readFileSync(templatePath));
    const data = createEmptyAppData();
    data.etaLibrary.draft.departureDate = '2026-12-22';
    data.etaLibrary.draft.departureTime = '03:26';
    data.etaLibrary.draft.departureUtcOffsetHours = 1;
    data.etaLibrary.draft.arrivalUtcOffsetHours = 2;
    data.etaLibrary.draft.arrivalDate = '';
    data.etaLibrary.draft.arrivalTime = '12:00';
    data.etaLibrary.draft.legs = [
      { ...data.etaLibrary.draft.legs[0]!, distanceNm: 100, speedKnots: 10 },
    ];
    const out = await fillPplanVoyagePlanDocx(template, data);
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(out);
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml).toContain('>22.12.2026 03:26</w:t>');
    expect(xml).toContain('>22.12.2026 14:26</w:t>');
    expect(xml).not.toContain('>12:00</w:t>');
  });

  it('writes §1.13 reporting and the other passage tables', async () => {
    const templatePath = resolve(
      process.cwd(),
      'public/templates/pplan/2M-0101_Voyage_Plan.docx',
    );
    const template = new Uint8Array(readFileSync(templatePath));
    const data = createEmptyAppData();
    data.pplanLibrary.draft.passage.reporting = [
      {
        stationName: 'GOFREP',
        vhfChannel: '12',
        position: '1',
        remarks: 'Mandatory ship reporting in the Gulf of Finland',
      },
    ];
    data.pplanLibrary.draft.passage.bridges = [
      {
        name: 'Köhlbrandbrücke',
        position: '53-32N',
        verticalClearance: '53',
        horizontalClearance: '100',
      },
    ];
    data.ship.heightKeelToMastTop = '40.0';
    data.pplanLibrary.draft.ukc.draftFwdM = '8.0';
    data.pplanLibrary.draft.ukc.draftAftM = '8.0';
    data.pplanLibrary.draft.passage.minBridgeVerticalClearanceM = '2.0';
    data.pplanLibrary.draft.passage.traffic = [
      { area: 'Kadetrenden', description: 'Heavy crossing traffic' },
    ];
    data.pplanLibrary.draft.passage.noGo = [
      { area: 'Shallow bank', description: 'Keep clear' },
    ];
    data.pplanLibrary.draft.passage.pilotage = [
      {
        fromTo: 'Klaipeda roads – berth',
        stationName: 'Klaipeda Pilots',
        vhfChannel: '9',
        positionOrTime: '1 h before',
      },
    ];
    data.pplanLibrary.draft.passage.anchorages = [
      { name: 'Klaipeda roads', position: '55-43N 021-00E' },
    ];
    const out = await fillPplanVoyagePlanDocx(template, data);
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(out);
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml).toContain('>GOFREP</w:t>');
    expect(xml).toContain('>12</w:t>');
    expect(xml).toContain('>Mandatory ship reporting in the Gulf of Finland</w:t>');
    expect(xml).toContain('>Köhlbrandbrücke</w:t>');
    expect(xml).toContain('>32.0</w:t>');
    expect(xml).not.toContain('>2.0</w:t>');
    expect(xml).toContain('>Kadetrenden</w:t>');
    expect(xml).toContain('>Shallow bank</w:t>');
    expect(xml).toContain('>Klaipeda Pilots</w:t>');
    expect(xml).toContain('>Klaipeda roads</w:t>');
  });

  it('fills §1.21 tide Date and HW/LW cells', async () => {
    const templatePath = resolve(
      process.cwd(),
      'public/templates/pplan/2M-0101_Voyage_Plan.docx',
    );
    const template = new Uint8Array(readFileSync(templatePath));
    const data = createEmptyAppData();
    data.pplanLibrary.draft.tide = {
      station: '1445 Hamburg, Harburg Schleuse',
      sourceHwLw: 'Table1.pdf',
      sourceHourly: '',
      hourly: [],
      days: [
        {
          date: '21.12.2026',
          events: [
            { kind: 'HW', time: '00:51', heightM: '4.0' },
            { kind: 'LW', time: '08:10', heightM: '0.5' },
            { kind: 'HW', time: '13:23', heightM: '4.2' },
            { kind: 'LW', time: '20:55', heightM: '0.4' },
          ],
        },
      ],
    };
    const out = await fillPplanVoyagePlanDocx(template, data);
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(out);
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml).toContain('>21.12</w:t>');
    expect(xml).toContain('>HW 1</w:t>');
    expect(xml).toContain('>LW 1</w:t>');
    expect(xml).toContain('>00:51 / 4.0</w:t>');
    expect(xml).toContain('>08:10 / 0.5</w:t>');
  });

  it('writes No tide table when the arrival port has none', async () => {
    const templatePath = resolve(
      process.cwd(),
      'public/templates/pplan/2M-0101_Voyage_Plan.docx',
    );
    const template = new Uint8Array(readFileSync(templatePath));
    const data = createEmptyAppData();
    const out = await fillPplanVoyagePlanDocx(template, data);
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(out);
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml).toContain('>No tide table</w:t>');
  });

  it('fills §1.2 bunker reserve cells', async () => {
    const templatePath = resolve(
      process.cwd(),
      'public/templates/pplan/2M-0101_Voyage_Plan.docx',
    );
    const template = new Uint8Array(readFileSync(templatePath));
    const data = createEmptyAppData();
    data.pplanLibrary.draft.bunkerReserve = {
      ...data.pplanLibrary.draft.bunkerReserve,
      requiredHs: '72',
      reserveHs: '68',
      robHs: '420',
      requiredLs: '42',
      reserveLs: '24',
      robLs: '145',
    };
    const out = await fillPplanVoyagePlanDocx(template, data);
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(out);
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml).toContain('>72</w:t>');
    expect(xml).toContain('>68</w:t>');
    expect(xml).toContain('>140</w:t>');
    expect(xml).toContain('>420</w:t>');
    expect(xml).toContain('>42</w:t>');
    expect(xml).toContain('>24</w:t>');
    expect(xml).toContain('>66</w:t>');
    expect(xml).toContain('>145</w:t>');
  });

  it('writes §1.24 names from the Home crew list by rank', async () => {
    const templatePath = resolve(
      process.cwd(),
      'public/templates/pplan/2M-0101_Voyage_Plan.docx',
    );
    const template = new Uint8Array(readFileSync(templatePath));
    const data = createEmptyAppData();
    data.crew = [
      {
        ...createEmptyCrewMember(),
        id: 'm',
        familyName: 'SAILING',
        givenNames: 'Master',
        rank: 'Master',
        onDepartureList: true,
      },
      {
        ...createEmptyCrewMember(),
        id: 'co',
        familyName: 'CHIEF',
        givenNames: 'Officer',
        rank: 'Ch.Off',
        onDepartureList: true,
      },
      {
        ...createEmptyCrewMember(),
        id: '2o',
        familyName: 'SECOND',
        givenNames: 'Officer',
        rank: '2nd Off',
        onDepartureList: true,
      },
    ];
    const out = await fillPplanVoyagePlanDocx(template, data);
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(out);
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml).toContain('>SECOND Officer / 2nd Off</w:t>');
    expect(xml).toContain('>SAILING Master</w:t>');
    expect(xml).toContain('>CHIEF Officer</w:t>');
    expect(xml).toContain('>SECOND Officer</w:t>');
  });

  it('places stored signatures to the right of the §1.24 names', async () => {
    const templatePath = resolve(
      process.cwd(),
      'public/templates/pplan/2M-0101_Voyage_Plan.docx',
    );
    const template = new Uint8Array(readFileSync(templatePath));
    const data = createEmptyAppData();
    data.crew = [
      {
        ...createEmptyCrewMember(),
        id: '2o',
        familyName: 'SECOND',
        givenNames: 'Officer',
        rank: '2nd Off',
        onDepartureList: true,
      },
    ];
    const png = Uint8Array.from(
      atob(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      ),
      (ch) => ch.charCodeAt(0),
    );
    const out = await fillPplanVoyagePlanDocx(template, data, [
      { field: 'Text126', occ: 0, png },
      { field: 'Text130', occ: 0, png },
    ]);
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(out);
    const xml = await zip.file('word/document.xml')!.async('string');
    const rels = await zip.file('word/_rels/document.xml.rels')!.async('string');
    expect(xml).toContain('>SECOND Officer / 2nd Off</w:t>');
    expect(xml).toContain('<wp:positionH relativeFrom="column"><wp:posOffset>');
    expect(xml).toContain('<wp:posOffset>0</wp:posOffset>');
    expect(xml.match(/<wp:anchor /g)?.length).toBe(2);
    expect(rels).toContain('media/pplan-sig-1.png');
    expect(zip.file('word/media/pplan-sig-1.png')).toBeTruthy();
    expect(zip.file('word/media/pplan-sig-2.png')).toBeFalsy();
  });

  it('uses a separate size and offset for each §1.24 signature line', async () => {
    const templatePath = resolve(
      process.cwd(),
      'public/templates/pplan/2M-0101_Voyage_Plan.docx',
    );
    const template = new Uint8Array(readFileSync(templatePath));
    const data = createEmptyAppData();
    data.crew = [
      {
        ...createEmptyCrewMember(),
        id: '2o',
        familyName: 'SECOND',
        givenNames: 'Officer',
        rank: '2nd Off',
        onDepartureList: true,
      },
    ];
    const png = Uint8Array.from(
      atob(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      ),
      (ch) => ch.charCodeAt(0),
    );
    const out = await fillPplanVoyagePlanDocx(template, data, [
      {
        field: 'Text126',
        occ: 0,
        png,
        layout: { heightMm: 10, offsetXMm: 0, offsetYMm: 0 },
      },
      {
        field: 'Text130',
        occ: 0,
        png,
        layout: { heightMm: 5, offsetXMm: 2, offsetYMm: -1 },
      },
    ]);
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(out);
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml).toContain('cy="360000"');
    expect(xml).toContain('cy="180000"');
    expect(xml).toContain('<wp:posOffset>-36000</wp:posOffset>');
    expect(xml.match(/<wp:anchor /g)?.length).toBe(2);
    expect(zip.file('word/media/pplan-sig-1.png')).toBeTruthy();
    expect(zip.file('word/media/pplan-sig-2.png')).toBeFalsy();
  });
});
