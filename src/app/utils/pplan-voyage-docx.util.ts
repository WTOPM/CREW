import JSZip from 'jszip';
import type { AppData } from '../models/crew.models';
import { formatPplanUkcLatLon } from './pplan-ukc-format.util';
import { etaPlanArrivalLocal } from './eta-calculator.util';
import { computePplanVisibleWaypoints } from './pplan-waypoint-list.util';
import {
  buildPplanTideDisplayGrid,
  selectPplanTideDaysForWord,
} from './pplan-totaltide.util';
import { pplanTideTableHasData } from '../models/pplan-tide.models';
import { resolvePplanBunkerWordValues } from './pplan-bunker-reserve.util';
import { formatPplanMarsecWordText } from './pplan-marsec.util';
import { pplanShipAirDraftFromData } from './pplan-air-draft.util';
import { pplanIsoWeekEdition } from './pplan-publications.util';
import {
  estimatePplanRollPeriod,
  pplanVoyageRollPeriodS,
} from './pplan-roll-period.util';
import { pplanVoyageRollAmplitudeDeg } from './pplan-roll-amplitude.util';
import { buildPplanApprovalWrites } from './pplan-approval-crew.util';
import { buildPplanSquat } from './pplan-squat.util';
import { buildPplanWeatherFillFromData } from './pplan-weather.util';
import { applyPplanWaypointAutoFill } from './pplan-waypoint-fill.util';
import { pplanEcdisRouteStorageName } from './pplan-route-storage.util';
import { buildPplanBerthPrecautionWrites } from './pplan-berth-precautions.util';
import {
  applyPplanContingencyAuto,
  buildPplanContingencyLines,
  buildPplanContingencyWrites,
} from './pplan-contingency.util';
import { buildPplanEnvironmentalWrites } from './pplan-environmental.util';
import type { PplanPilotPort } from '../models/pplan-pilot-library.models';
import {
  insertPplanApprovalSignatures,
  type PplanVoyageSignatureImage,
} from './pplan-voyage-signature.util';
import type { PplanPassageBlock } from '../models/pplan.models';
import { PPLAN_PASSAGE_CAPS } from '../models/pplan.models';

/** Word Table 25 data-row capacity (§1.25). */
export const PPLAN_VOYAGE_WP_MAX_ROWS = 24;

/** Escape text for insertion into a WordprocessingML <w:t> node. */
function xmlEscape(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Replace the display result of the Nth FORMTEXT field named `fieldName`
 * (0-based occurrence among fields with that name).
 */
export function setWordFormTextOccurrence(
  documentXml: string,
  fieldName: string,
  occurrence: number,
  value: string,
): string {
  const nameToken = `<w:name w:val="${fieldName}"/>`;
  let searchFrom = 0;
  let found = -1;
  let nameAt = -1;
  while (found < occurrence) {
    nameAt = documentXml.indexOf(nameToken, searchFrom);
    if (nameAt < 0) return documentXml;
    found += 1;
    searchFrom = nameAt + nameToken.length;
  }

  const separateTag = '<w:fldChar w:fldCharType="separate"/>';
  const endTag = '<w:fldChar w:fldCharType="end"/>';
  const sepAt = documentXml.indexOf(separateTag, nameAt);
  if (sepAt < 0) return documentXml;
  const endAt = documentXml.indexOf(endTag, sepAt);
  if (endAt < 0) return documentXml;

  const resultRegion = documentXml.slice(sepAt, endAt);
  const tRe = /<w:t([^>]*)>([^<]*)<\/w:t>/;
  const m = tRe.exec(resultRegion);
  if (!m) return documentXml;

  const safe = xmlEscape(value);
  const attrs = m[1].includes('xml:space') ? m[1] : `${m[1]} xml:space="preserve"`;
  const replacedRegion = resultRegion.replace(tRe, `<w:t${attrs}>${safe}</w:t>`);
  return documentXml.slice(0, sepAt) + replacedRegion + documentXml.slice(endAt);
}

/** Tick or clear the Nth legacy form checkbox with this field name. */
export function setWordFormCheckboxOccurrence(
  documentXml: string,
  fieldName: string,
  occurrence: number,
  checked: boolean,
): string {
  const nameToken = `<w:name w:val="${fieldName}"/>`;
  let searchFrom = 0;
  let found = -1;
  let nameAt = -1;
  while (found < occurrence) {
    nameAt = documentXml.indexOf(nameToken, searchFrom);
    if (nameAt < 0) return documentXml;
    found += 1;
    searchFrom = nameAt + nameToken.length;
  }
  const boxAt = documentXml.indexOf('<w:checkBox>', nameAt);
  const boxEnd = documentXml.indexOf('</w:checkBox>', boxAt);
  if (boxAt < 0 || boxEnd < 0) return documentXml;
  const next =
    checked
      ? '<w:checkBox><w:sizeAuto/><w:checked w:val="1"/></w:checkBox>'
      : '<w:checkBox><w:sizeAuto/><w:default w:val="0"/></w:checkBox>';
  return documentXml.slice(0, boxAt) + next + documentXml.slice(boxEnd + '</w:checkBox>'.length);
}

function formatTz(hours: number | null | undefined): string {
  if (hours == null || !Number.isFinite(hours)) return '';
  const sign = hours >= 0 ? '+' : '';
  const abs = Math.abs(hours);
  return Number.isInteger(abs) ? `${sign}${hours}` : `${sign}${hours}`;
}

function formatEtaDateTime(dateIso: string, time: string): string {
  const d = String(dateIso ?? '').trim();
  const t = String(time ?? '').trim();
  if (!d) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d);
  const datePart = m ? `${m[3]}.${m[2]}.${m[1]}` : d;
  return t ? `${datePart} ${t}` : datePart;
}

function formatRouteNum(n: number | null | undefined, maxDecimals = 3): string {
  if (n == null || !Number.isFinite(n)) return '';
  const rounded = Math.round(n * 10 ** maxDecimals) / 10 ** maxDecimals;
  if (Number.isInteger(rounded)) return String(rounded);
  return String(rounded);
}

export type PplanVoyageFormWrite = { name: string; occ: number; value: string };

export interface PplanVoyageWaypointFillResult {
  writes: PplanVoyageFormWrite[];
  written: number;
  truncated: boolean;
}

export type PplanVoyageWpSourcePoint = {
  index: number;
  name?: string;
  lat: number | null;
  lon: number | null;
  course: number | null;
  distanceNm: number;
  ttlDistNm: number;
  distanceToGoNm?: number;
  ukc?: string;
  fixingMethod?: string;
  fixIntervalMin?: string;
};

/**
 * Build FORMTEXT writes for §1.25 (FROM/TO + up to 24 WP rows).
 * Column map: Text134…Text140, Text141×2 (method + interval).
 */
export function buildPplanVoyageWaypointWrites(
  points: PplanVoyageWpSourcePoint[] | null | undefined,
  fromPort: string,
  toPort: string,
): PplanVoyageWaypointFillResult {
  const writes: PplanVoyageFormWrite[] = [
    { name: 'Text132', occ: 0, value: fromPort.trim() },
    { name: 'Text133', occ: 0, value: toPort.trim() },
  ];

  const all = Array.isArray(points) ? points : [];
  const truncated = all.length > PPLAN_VOYAGE_WP_MAX_ROWS;
  const rows = all.slice(0, PPLAN_VOYAGE_WP_MAX_ROWS);

  for (let i = 0; i < rows.length; i++) {
    const p = rows[i]!;
    const coords =
      p.lat != null && p.lon != null
        ? formatPplanUkcLatLon({ lat: p.lat, lon: p.lon })
        : { lat: '', lon: '' };
    const dtg =
      p.distanceToGoNm != null && Number.isFinite(p.distanceToGoNm)
        ? formatRouteNum(p.distanceToGoNm)
        : '';

    writes.push({ name: 'Text134', occ: i, value: String(p.index || i + 1) });
    writes.push({ name: 'Text135', occ: i, value: coords.lat });
    writes.push({ name: 'Text136', occ: i, value: coords.lon });
    writes.push({ name: 'Text137', occ: i, value: formatRouteNum(p.course, 1) });
    writes.push({ name: 'Text138', occ: i, value: formatRouteNum(p.distanceNm) });
    writes.push({ name: 'Text139', occ: i, value: dtg });
    writes.push({ name: 'Text140', occ: i, value: String(p.ukc ?? '').trim() });
    // Two Text141 per row: bearing/method, then time interval
    writes.push({
      name: 'Text141',
      occ: i * 2,
      value: String(p.fixingMethod ?? '').trim(),
    });
    writes.push({
      name: 'Text141',
      occ: i * 2 + 1,
      value: String(p.fixIntervalMin ?? '').trim(),
    });
  }

  return { writes, written: rows.length, truncated };
}

/**
 * §1.13–1.18 passage tables. Field names follow the blank 2M-0101 template,
 * including names reused by Traffic and No-Go.
 */
export function buildPplanPassageWrites(passage: PplanPassageBlock): PplanVoyageFormWrite[] {
  const writes: PplanVoyageFormWrite[] = [];
  const cell = (name: string, occ: number, value: string | undefined) => {
    writes.push({ name, occ, value: String(value ?? '').trim() });
  };

  const reporting = [
    ['Text36', 'Text41', 'Text42', 'Text47'],
    ['Text37', 'Text40', 'Text43', 'Text46'],
    ['Text38', 'Text39', 'Text44', 'Text45'],
  ] as const;
  passage.reporting.slice(0, PPLAN_PASSAGE_CAPS.reporting).forEach((row, i) => {
    const fields = reporting[i]!;
    cell(fields[0], 0, row.stationName);
    cell(fields[1], 0, row.vhfChannel);
    cell(fields[2], 0, row.position);
    cell(fields[3], 0, row.remarks);
  });

  const bridges = [
    ['Text48', 'Text53', 'Text54', 'Text57'],
    ['Text49', 'Text52', 'Text55', 'Text58'],
    ['Text50', 'Text51', 'Text56', 'Text59'],
  ] as const;
  passage.bridges.slice(0, PPLAN_PASSAGE_CAPS.bridges).forEach((row, i) => {
    const fields = bridges[i]!;
    cell(fields[0], 0, row.name);
    cell(fields[1], 0, row.position);
    cell(fields[2], 0, row.verticalClearance);
    cell(fields[3], 0, row.horizontalClearance);
  });
  cell('Text60', 0, passage.minBridgeVerticalClearanceM);

  const traffic = [
    ['Text61', 0, 'Text68', 0],
    ['Text62', 0, 'Text67', 0],
    ['Text63', 0, 'Text66', 0],
    ['Text64', 0, 'Text65', 0],
  ] as const;
  passage.traffic.slice(0, PPLAN_PASSAGE_CAPS.traffic).forEach((row, i) => {
    const fields = traffic[i]!;
    cell(fields[0], fields[1], row.area);
    cell(fields[2], fields[3], row.description);
  });

  const noGo = [
    ['Text61', 1, 'Text68', 1],
    ['Text62', 1, 'Text67', 1],
    ['Text62', 2, 'Text67', 2],
    ['Text62', 3, 'Text67', 3],
  ] as const;
  passage.noGo.slice(0, PPLAN_PASSAGE_CAPS.noGo).forEach((row, i) => {
    const fields = noGo[i]!;
    cell(fields[0], fields[1], row.area);
    cell(fields[2], fields[3], row.description);
  });

  const pilotage: Array<readonly [string, number, string, number, string, number, string, number]> = [
    ['Text69', 0, 'Text74', 0, 'Text75', 0, 'Text80', 0],
    ['Text69', 1, 'Text74', 1, 'Text75', 1, 'Text80', 1],
    ['Text70', 0, 'Text73', 0, 'Text76', 0, 'Text79', 0],
    ['Text71', 0, 'Text72', 0, 'Text77', 0, 'Text78', 0],
  ];
  passage.pilotage.slice(0, PPLAN_PASSAGE_CAPS.pilotage).forEach((row, i) => {
    const fields = pilotage[i]!;
    cell(fields[0], fields[1], row.fromTo);
    cell(fields[2], fields[3], row.stationName);
    cell(fields[4], fields[5], row.vhfChannel);
    cell(fields[6], fields[7], row.positionOrTime);
  });

  const anchorages: Array<readonly [string, number, string, number]> = [
    ['Text81', 0, 'Text84', 0],
    ['Text81', 1, 'Text84', 1],
    ['Text82', 0, 'Text83', 0],
  ];
  passage.anchorages.slice(0, PPLAN_PASSAGE_CAPS.anchorages).forEach((row, i) => {
    const fields = anchorages[i]!;
    cell(fields[0], fields[1], row.name);
    cell(fields[2], fields[3], row.position);
  });

  return writes;
}

/** Prefer P.PLAN working list (visible only); else raw ETA CSV. */
export function resolvePplanVoyageWaypointPoints(data: AppData): PplanVoyageWpSourcePoint[] {
  const working = data.pplanLibrary.draft.waypointList?.rows ?? [];
  if (working.length) {
    return computePplanVisibleWaypoints(working).map((r) => ({
      index: r.displayNo,
      name: r.name,
      lat: r.lat,
      lon: r.lon,
      course: r.course,
      distanceNm: r.distanceNm,
      ttlDistNm: r.ttlDistNm,
      distanceToGoNm: r.distanceToGoNm,
      ukc: r.ukc,
      fixingMethod: r.fixingMethod,
      fixIntervalMin: r.fixIntervalMin,
    }));
  }

  const csv = data.etaLibrary.importedRoute?.points ?? [];
  const totalTtl = csv.reduce((max, p) => Math.max(max, Number(p.ttlDistNm) || 0), 0);
  return csv.map((p) => {
    const ttl = Number(p.ttlDistNm);
    return {
      index: p.index,
      name: p.name,
      lat: p.lat,
      lon: p.lon,
      course: p.course,
      distanceNm: p.distanceNm,
      ttlDistNm: p.ttlDistNm,
      distanceToGoNm:
        Number.isFinite(ttl) && totalTtl > 0 ? Math.max(0, totalTtl - ttl) : 0,
    };
  });
}

function applyFormWrites(xml: string, writes: PplanVoyageFormWrite[]): string {
  const byName = new Map<string, Array<{ occ: number; value: string }>>();
  for (const h of writes) {
    const list = byName.get(h.name) ?? [];
    list.push({ occ: h.occ, value: h.value });
    byName.set(h.name, list);
  }
  let out = xml;
  for (const [name, list] of byName) {
    for (const item of [...list].sort((a, b) => b.occ - a.occ)) {
      if (!item.value) continue;
      out = setWordFormTextOccurrence(out, name, item.occ, item.value);
    }
  }
  return out;
}

/**
 * Fill Voyage Plan header, §1.1, loading (§1.5), §1.24 approval names, and §1.25 waypoint list.
 * Returns new .docx bytes (does not mutate the template buffer).
 */
export async function fillPplanVoyagePlanDocx(
  templateBytes: Uint8Array,
  data: AppData,
  signatures: readonly PplanVoyageSignatureImage[] = [],
  ports: readonly PplanPilotPort[] = [],
): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(templateBytes);
  const file = zip.file('word/document.xml');
  if (!file) throw new Error('Voyage Plan template missing word/document.xml');
  let xml = await file.async('string');

  const { ship } = data;
  const eta = data.etaLibrary.draft;
  const vessel = data.pplanLibrary.vessel;
  const draft = data.pplanLibrary.draft;
  const loading = draft.loading;

  const header: PplanVoyageFormWrite[] = [
    { name: 'Text5', occ: 0, value: ship.name.trim() },
    { name: 'Text6', occ: 0, value: ship.voyageNumber.trim() },
    { name: 'Text7', occ: 0, value: ship.portOfCall.trim() },
    { name: 'Text10', occ: 0, value: ship.nextPortOfCall.trim() },
    { name: 'Text7', occ: 1, value: formatTz(eta.departureUtcOffsetHours) },
    { name: 'Text7', occ: 2, value: formatTz(eta.arrivalUtcOffsetHours) },
    { name: 'Text7', occ: 3, value: draft.densityFrom || draft.ukc.densityDep },
    { name: 'Text7', occ: 4, value: draft.densityTo || draft.ukc.densityArr },
    {
      name: 'Text8',
      occ: 0,
      value: formatEtaDateTime(eta.departureDate, eta.departureTime),
    },
    {
      name: 'Text11',
      occ: 0,
      value: (() => {
        const arrival = etaPlanArrivalLocal(eta);
        if (arrival) return `${arrival.dateDmy} ${arrival.time}`;
        return formatEtaDateTime(eta.arrivalDate || ship.dateOfArrival || '', eta.arrivalTime);
      })(),
    },
    // §1.1
    { name: 'Text12', occ: 0, value: vessel.positionFixingOpenSeaMin },
    { name: 'Text13', occ: 0, value: vessel.positionFixingCoastalMin },
    { name: 'Text14', occ: 0, value: vessel.positionFixingPilotageMin },
  ];

  xml = applyFormWrites(xml, header);

  // §1.2 bunker reserve — HS Text1/2/3/4, LS Text1 occ 1–4
  const bunkers = resolvePplanBunkerWordValues({
    eta,
    speeds: data.shipSpeeds,
    curve: data.shipFoCurve ?? [],
    ukc: draft.ukc,
    bunker: draft.bunkerReserve,
  });
  xml = applyFormWrites(xml, [
    { name: 'Text1', occ: 0, value: bunkers.requiredHs },
    { name: 'Text1', occ: 1, value: bunkers.requiredLs },
    { name: 'Text2', occ: 0, value: bunkers.reserveHs },
    { name: 'Text1', occ: 2, value: bunkers.reserveLs },
    { name: 'Text3', occ: 0, value: bunkers.totalHs },
    { name: 'Text1', occ: 3, value: bunkers.totalLs },
    { name: 'Text4', occ: 0, value: bunkers.robHs },
    { name: 'Text1', occ: 4, value: bunkers.robLs },
  ]);

  // Draughts from condition (fwd/aft pairs Text147/Text148 appear multiple times)
  const fwd = draft.ukc.draftFwdM.trim();
  const aft = draft.ukc.draftAftM.trim();
  if (fwd || aft) {
    xml = setWordFormTextOccurrence(xml, 'Text147', 0, fwd);
    xml = setWordFormTextOccurrence(xml, 'Text148', 0, aft);
    // Expected arrival = same as departure (agreed)
    xml = setWordFormTextOccurrence(xml, 'Text147', 2, fwd);
    xml = setWordFormTextOccurrence(xml, 'Text148', 2, aft);
  }

  // §1.4 expected maximum draught including the §1.3 squat
  const squat = buildPplanSquat({
    vessel,
    ukc: draft.ukc,
    draftMidM: loading.draftMidM,
    speeds: data.shipSpeeds,
  });
  if (!squat.missing.length) {
    if (squat.draftFwdInclM) xml = setWordFormTextOccurrence(xml, 'Text147', 1, squat.draftFwdInclM);
    if (squat.draftAftInclM) xml = setWordFormTextOccurrence(xml, 'Text148', 1, squat.draftAftInclM);
  }

  // §1.5 loading — Text2 occurrences (document order)
  const rollPeriod = pplanVoyageRollPeriodS(
    loading.rollingPeriodS,
    estimatePplanRollPeriod({
      gmM: loading.gmCorrectedM,
      breadthM: vessel.breadthM,
      lbpM: vessel.lbpM,
      loaM: vessel.loaM,
      draftMidM: loading.draftMidM,
      draftFwdM: draft.ukc.draftFwdM,
      draftAftM: draft.ukc.draftAftM,
    }),
  );
  const loadingWrites: PplanVoyageFormWrite[] = [
    { name: 'Text2', occ: 1, value: loading.gmCorrectedM },
    { name: 'Text2', occ: 2, value: loading.cargoMt },
    { name: 'Text2', occ: 3, value: rollPeriod },
    { name: 'Text2', occ: 4, value: loading.ballastWaterT },
    { name: 'Text2', occ: 5, value: pplanVoyageRollAmplitudeDeg(loading.rollingAmplitudeDeg, rollPeriod) },
    { name: 'Text2', occ: 6, value: loading.freshWaterT },
    { name: 'Text2', occ: 7, value: loading.bunkersMt },
  ];
  xml = applyFormWrites(xml, loadingWrites);

  // §1.6 Minimum UKC in compliance — Yes
  xml = setWordFormCheckboxOccurrence(xml, 'Kontrollkästchen2', 0, true);

  // §1.7 Ship security — voyage level, default MARSEC 1, with a short description
  xml = setWordFormTextOccurrence(
    xml,
    'Text16',
    0,
    formatPplanMarsecWordText(draft.marsecLevel || ship.presentMarsecLevel),
  );

  // §1.8 / §1.9 publication lines. Text16 occ 0 is the security text.
  const pubs = vessel.publications;
  xml = applyFormWrites(xml, [
    { name: 'Text16', occ: 1, value: pubs.admiraltySailingDirections },
    { name: 'Text17', occ: 0, value: pubs.admiraltyListOfLights },
    { name: 'Text17', occ: 1, value: pubs.admiraltyListOfRadioSignals },
    { name: 'Text18', occ: 0, value: pubs.navtexAreas },
    { name: 'Text19', occ: 0, value: pubs.admiraltySailingDirections },
    { name: 'Text20', occ: 0, value: pubs.admiraltyTideTables },
    { name: 'Text21', occ: 0, value: pubs.pilotRouteingCharts.trim() || 'N/A' },
  ]);

  // §1.10 where the voyage is, and where weather information is obtained.
  const weather = buildPplanWeatherFillFromData(data, ports);
  if (weather) {
    xml = applyFormWrites(xml, [
      { name: 'Text22', occ: 0, value: weather.lines[0] },
      { name: 'Text23', occ: 0, value: weather.lines[1] },
      { name: 'Text171', occ: 0, value: weather.lines[2] },
      { name: 'Text172', occ: 0, value: weather.lines[3] },
    ]);
    const stationFields = [
      ['Text24', 'Text29', 'Text30'],
      ['Text25', 'Text28', 'Text31'],
      ['Text26', 'Text27', 'Text32'],
    ] as const;
    weather.stations.forEach((row, i) => {
      const fields = stationFields[i];
      if (!fields) return;
      xml = applyFormWrites(xml, [
        { name: fields[0], occ: 0, value: row.name },
        { name: fields[1], occ: 0, value: row.frequency },
        { name: fields[2], occ: 0, value: row.timeUtc },
      ]);
    });
  }

  // §1.19 — Yes on every question, No left clear, current ISO week in the NtM box.
  const yesBoxes: Array<[string, number]> = [
    ['Kontrollkästchen3', 0],
    ['Kontrollkästchen3', 1],
    ['Kontrollkästchen4', 0],
    ['Kontrollkästchen3', 2],
  ];
  const noBoxes: Array<[string, number]> = [
    ['Kontrollkästchen5', 0],
    ['Kontrollkästchen5', 1],
    ['Kontrollkästchen6', 0],
    ['Kontrollkästchen5', 2],
  ];
  for (const [name, occ] of yesBoxes) xml = setWordFormCheckboxOccurrence(xml, name, occ, true);
  for (const [name, occ] of noBoxes) xml = setWordFormCheckboxOccurrence(xml, name, occ, false);
  xml = setWordFormTextOccurrence(xml, 'Text144', 0, pplanIsoWeekEdition());

  // §1.21 Tide schedule is the arrival port only. No loaded table means the port has none.
  const arrNoTideTable = draft.arrNoTideTable || !pplanTideTableHasData(draft.tide);
  if (arrNoTideTable) {
    xml = setWordFormTextOccurrence(xml, 'Text90', 0, 'No tide table');
  }
  const tideDays = arrNoTideTable
    ? []
    : selectPplanTideDaysForWord(
        draft.tide.days,
        etaPlanArrivalLocal(eta)?.dateIso || eta.arrivalDate || ship.dateOfArrival || '',
      );
  if (tideDays.length) {
    const grid = buildPplanTideDisplayGrid(tideDays);
    const dateFields = ['Text90', 'Text101', 'Text102', 'Text103', 'Text104'] as const;
    const colFields = ['Text91', 'Text110', 'Text119', 'Text120', 'Text121'] as const;
    for (let c = 0; c < dateFields.length; c++) {
      xml = setWordFormTextOccurrence(xml, dateFields[c]!, 0, grid.shortDates[c] ?? '');
    }
    for (let r = 0; r < grid.rows.length; r++) {
      const row = grid.rows[r]!;
      xml = setWordFormTextOccurrence(xml, 'Text96', r, row.label);
      for (let c = 0; c < colFields.length; c++) {
        xml = setWordFormTextOccurrence(xml, colFields[c]!, r, row.cells[c]?.text ?? '');
      }
    }
  }

  xml = applyFormWrites(
    xml,
    buildPplanPassageWrites({
      ...draft.passage,
      minBridgeVerticalClearanceM: pplanShipAirDraftFromData(data),
    }),
  );

  // §1.20 Precautions at berth. Blank cells are written as N/A.
  xml = applyFormWrites(xml, buildPplanBerthPrecautionWrites(draft.berthPrecautions));

  // §1.11 — officer text, or references to the company SMS ECP documents.
  const contingency = applyPplanContingencyAuto(
    draft.contingencyLines,
    buildPplanContingencyLines(),
    draft.contingencyManual,
  );
  xml = applyFormWrites(xml, buildPplanContingencyWrites(contingency));

  // §1.12 Special Areas. Enter and leave stay blank until the officer types them.
  const environmental = buildPplanEnvironmentalWrites(draft.environmental);
  xml = applyFormWrites(xml, environmental.texts);
  for (const box of environmental.checks) {
    xml = setWordFormCheckboxOccurrence(xml, box.name, box.occ, box.checked);
  }

  // §1.22 ECDIS name is folder/route number from ETA. GPS stays empty.
  const ecdisName = pplanEcdisRouteStorageName({
    importedRoute: data.etaLibrary.importedRoute,
    draft: eta,
  });
  if (ecdisName) xml = setWordFormTextOccurrence(xml, 'Text91', 5, ecdisName);

  // §1.25 Waypoint list — P.PLAN working list (visible) or ETA CSV fallback
  const fromPort = (ship.portOfCall || eta.fromPort || '').trim();
  const toPort = (ship.nextPortOfCall || eta.toPort || '').trim();
  const wp = buildPplanVoyageWaypointWrites(
    applyPplanWaypointAutoFill(resolvePplanVoyageWaypointPoints(data), data, ports),
    fromPort,
    toPort,
  );
  xml = applyFormWrites(xml, wp.writes);

  // §1.24 — names from the Home crew list, matched by rank.
  xml = applyFormWrites(xml, buildPplanApprovalWrites(data));
  xml = await insertPplanApprovalSignatures(zip, xml, signatures);

  zip.file('word/document.xml', xml);
  const out = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
  });
  return out;
}

/** Result metadata for UI toasts (call before/after build). */
export function pplanVoyageWaypointFillMeta(data: AppData): {
  pointCount: number;
  written: number;
  truncated: boolean;
  hasCsv: boolean;
} {
  const points = resolvePplanVoyageWaypointPoints(data);
  const hasCsv =
    points.length > 0 || (data.etaLibrary.importedRoute?.points.length ?? 0) > 0;
  const written = Math.min(points.length, PPLAN_VOYAGE_WP_MAX_ROWS);
  return {
    pointCount: points.length,
    written,
    truncated: points.length > PPLAN_VOYAGE_WP_MAX_ROWS,
    hasCsv,
  };
}

export function pplanVoyageFileName(data: AppData): string {
  const voy = (data.ship.voyageNumber || 'voyage').trim().replace(/[\\/:*?"<>|]+/g, '_');
  const from = (data.ship.portOfCall || 'from').trim().replace(/[\\/:*?"<>|]+/g, '_');
  const to = (data.ship.nextPortOfCall || 'to').trim().replace(/[\\/:*?"<>|]+/g, '_');
  return `2M-0101_Voyage_Plan_${voy}_${from}-${to}.docx`;
}
