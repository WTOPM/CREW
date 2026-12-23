import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createEmptyAppData } from '../data/empty-app-data';
import { createEtaLeg } from '../models/eta.models';
import { etaPlanArrivalLocal } from './eta-calculator.util';
import {
  buildPplanVoyageWaypointWrites,
  fillPplanVoyagePlanDocx,
  PPLAN_VOYAGE_WP_MAX_ROWS,
  setWordFormTextOccurrence,
} from './pplan-voyage-docx.util';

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
    expect(xml).toContain('MARSEC 1 — normal security, routine protective measures');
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
});
