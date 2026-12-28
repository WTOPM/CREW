import type { EtaImportedRoute, EtaPlan } from './eta.models';
import { normalizeEtaLibrary } from './eta.models';
import { SHIP_SPEED_ORDER_IDS, type ShipSpeedOrderId } from './ship-speeds.models';
import {
  normalizePplanMarsecLevel,
  type PplanMarsecLevel,
} from '../utils/pplan-marsec.util';
import {
  normalizePplanCatzocCode,
  type PplanCatzocCode,
} from '../utils/pplan-catzoc.util';
import {
  createEmptyPplanWaypointList,
  normalizePplanWaypointList,
  type PplanWaypointListState,
} from '../utils/pplan-waypoint-list.util';
import {
  createEmptyPplanTideTable,
  normalizePplanTideTable,
  type PplanTideTable,
} from './pplan-tide.models';
import {
  createDefaultPplanBerthOptionLists,
  createDefaultPplanBerthPrecautions,
  normalizePplanBerthOptionLists,
  normalizePplanBerthPrecautions,
  type PplanBerthOptionLists,
  type PplanBerthPrecautions,
} from '../utils/pplan-berth-precautions.util';
import {
  createDefaultPplanPilotChartOptions,
  normalizePplanPilotChartOptions,
  pplanPilotChartValue,
} from '../utils/pplan-pilot-charts.util';
import { normalizePplanContingencyLines } from '../utils/pplan-contingency.util';
import { normalizePplanSignatureLayoutsByCrewId } from '../utils/pplan-signature-layout.util';
import {
  createDefaultPplanEnvironmental,
  createDefaultPplanEnvironmentalZones,
  normalizePplanEnvironmental,
  normalizePplanEnvironmentalZones,
  type PplanEnvironmental,
  type PplanEnvironmentalZone,
} from '../utils/pplan-environmental.util';

/** Voyage stage columns on 2M-0103 UKC sheet. */
export const PPLAN_UKC_LEGS = ['dep', 'sea', 'arr'] as const;
export type PplanUkcLeg = (typeof PPLAN_UKC_LEGS)[number];

export const PPLAN_UKC_LEG_LABELS: Record<PplanUkcLeg, string> = {
  dep: 'Departure (ALCO–BOSP)',
  sea: 'Sea Passage (BOSP–EOSP)',
  arr: 'Arrival (EOSP–FLA)',
};

/** Default telegraph order id per UKC column. */
export const PPLAN_UKC_DEFAULT_SPEED_ORDER: Record<PplanUkcLeg, ShipSpeedOrderId> = {
  dep: 'slowAhead',
  sea: 'fullAhead',
  arr: 'slowAhead',
};

/** §§1.13–1.18 passage table keys (Word Voyage Plan). */
export const PPLAN_PASSAGE_SECTIONS = [
  'reporting',
  'bridges',
  'traffic',
  'noGo',
  'pilotage',
  'anchorages',
] as const;
export type PplanPassageSectionId = (typeof PPLAN_PASSAGE_SECTIONS)[number];

/** Word template max data rows per section. */
export const PPLAN_PASSAGE_CAPS: Record<PplanPassageSectionId, number> = {
  reporting: 3,
  bridges: 3,
  traffic: 4,
  noGo: 4,
  pilotage: 4,
  anchorages: 3,
};

export interface PplanReportingRow {
  stationName: string;
  vhfChannel: string;
  position: string;
  remarks: string;
}

export interface PplanBridgeRow {
  name: string;
  position: string;
  verticalClearance: string;
  horizontalClearance: string;
}

export interface PplanTrafficRow {
  area: string;
  description: string;
}

export interface PplanNoGoRow {
  area: string;
  description: string;
}

export interface PplanPilotageRow {
  fromTo: string;
  stationName: string;
  vhfChannel: string;
  positionOrTime: string;
}

export interface PplanAnchorageRow {
  name: string;
  position: string;
}

export type PplanPassageRowBySection = {
  reporting: PplanReportingRow;
  bridges: PplanBridgeRow;
  traffic: PplanTrafficRow;
  noGo: PplanNoGoRow;
  pilotage: PplanPilotageRow;
  anchorages: PplanAnchorageRow;
};

/** Catalog entry = voyage row fields + id + near-port tag for sorting/filter. */
export type PplanCatalogItem<T> = T & {
  id: string;
  nearPort: string;
  label: string;
};

export type PplanCatalogs = {
  [K in PplanPassageSectionId]: PplanCatalogItem<PplanPassageRowBySection[K]>[];
};

/** Voyage-selected rows that feed 2M-0101 generate. */
export interface PplanPassageBlock {
  reporting: PplanReportingRow[];
  bridges: PplanBridgeRow[];
  traffic: PplanTrafficRow[];
  noGo: PplanNoGoRow[];
  pilotage: PplanPilotageRow[];
  anchorages: PplanAnchorageRow[];
  /** Footnote under §1.14 Bridges. */
  minBridgeVerticalClearanceM: string;
}

export interface PplanVesselSettings {
  loaM: string;
  breadthM: string;
  lbpM: string;
  /** Distance from the stern to the mast / highest point [m]. Air-draft geometry. */
  aftDraftToHighestM: string;
  /** Fresh-water allowance [mm]. */
  fwAllowanceMm: string;
  positionFixingOpenSeaMin: string;
  positionFixingCoastalMin: string;
  positionFixingPilotageMin: string;
  /** Later: CSV index presets for pilot-out / mid / pilot-in. */
  ukcCsvPresetDepIndex: string;
  ukcCsvPresetSeaIndex: string;
  ukcCsvPresetArrIndex: string;
  publications: PplanPublicationsSettings;
}

export interface PplanPublicationsSettings {
  admiraltySailingDirections: string;
  admiraltyListOfLights: string;
  admiraltyListOfRadioSignals: string;
  navtexAreas: string;
  admiraltyTideTables: string;
  pilotRouteingCharts: string;
  others: string;
  navareaNote: string;
  weatherRouteing: 'available' | 'not available' | '';
}

/** One Dep / Sea / Arr UKC input column (green cells only). */
export interface PplanUkcLegInputs {
  /** ShipSpeeds order id — drives displayed kn. */
  speedOrderId: ShipSpeedOrderId | '';
  /** Override kn if user typed a custom value (optional). */
  maxTransitSpeedKn: string;
  /** Increase draft due to list / heel [m]. */
  listAllowanceM: string;
  /** CSV waypoint index (1-based) for min chart-depth position. */
  csvPointIndex: string;
  chartDepthM: string;
  catzoc: PplanCatzocCode;
  /** Manual override when CATZOC is D/U or user wants a custom figure. */
  catzocAllowanceM: string;
  tideHeightM: string;
  /** Negative wave/swell margin. */
  seaStateAllowanceM: string;
  /** Negative master extra margin. */
  masterCorrectionM: string;
  /** `n/a` or a metres value. */
  overheadObstructionM: string;
  requiredUhcM: string;
}

export interface PplanUkcVoyageBlock {
  /** Shared FWD draught for all three columns. */
  draftFwdM: string;
  /** Shared AFT draught for all three columns. */
  draftAftM: string;
  /** Shared displacement [t]. */
  displacementT: string;
  densityDep: string;
  densitySea: string;
  densityArr: string;
  legs: Record<PplanUkcLeg, PplanUkcLegInputs>;
}

/** §1.5 loading condition + Voyage Plan Bunkers mt (from Condition Summary). */
export interface PplanLoadingCondition {
  /** HFO + LO + MDO sum [mt] — Word “Bunkers: ___ mt”. */
  bunkersMt: string;
  heavyFuelT: string;
  marineDieselT: string;
  lubricOilT: string;
  gmCorrectedM: string;
  /** Roll period [s]. Filled from GM' when Condition is loaded, unless a measured value was typed. */
  rollingPeriodS: string;
  /** True while rollingPeriodS is the IS Code estimate. */
  rollingPeriodAuto: boolean;
  /**
   * Rolling amplitude [°]. Filled as a moderate-weather estimate when the
   * rolling period is known, unless the officer typed a value.
   */
  rollingAmplitudeDeg: string;
  /** True while rollingAmplitudeDeg is the moderate-weather estimate. */
  rollingAmplitudeAuto: boolean;
  cargoMt: string;
  ballastWaterT: string;
  freshWaterT: string;
  /** Mid draught from Condition Summary (display only). */
  draftMidM: string;
}

/** §1.2 minimum safety reserve of bunkers (HS / LS columns). */
export interface PplanBunkerReserve {
  /** Column that Recalc writes: high sulphur or low sulphur. */
  activeFuel: 'hs' | 'ls';
  /** Ocean → 3 days reserve; coastal → 2 days. */
  passageKind: 'ocean' | 'coastal';
  requiredHs: string;
  requiredLs: string;
  reserveHs: string;
  reserveLs: string;
  robHs: string;
  robLs: string;
}

/** §1.24 — insert the stored crew signature on that approval line. */
export interface PplanApprovalSignatureFlags {
  prepared: boolean;
  master: boolean;
  chiefOfficer: boolean;
  secondOfficer: boolean;
  thirdOfficer: boolean;
}

/** Crew id chosen for each §1.24 line. Empty means match by rank. */
export interface PplanApprovalCrewIds {
  prepared: string;
  master: string;
  chiefOfficer: string;
  secondOfficer: string;
  thirdOfficer: string;
}

/** §1.24 signature size and nudge, millimetres. Offset X right, Y down. */
export interface PplanApprovalSignatureLayout {
  heightMm: number;
  offsetXMm: number;
  offsetYMm: number;
}

export const PPLAN_APPROVAL_SIGNATURE_KEYS = [
  'prepared',
  'master',
  'chiefOfficer',
  'secondOfficer',
  'thirdOfficer',
] as const;

export type PplanApprovalSignatureKey = (typeof PPLAN_APPROVAL_SIGNATURE_KEYS)[number];

/** §1.24 size and offset for each approval line. */
export type PplanApprovalSignatureLayouts = Record<
  PplanApprovalSignatureKey,
  PplanApprovalSignatureLayout
>;

export interface PplanVoyageDraft {
  id: string;
  name: string;
  updatedAt: string;
  /** Density From / To (Voyage Plan header). */
  densityFrom: string;
  densityTo: string;
  /** §1.7 ISPS / MARSEC level for this voyage. Default 1. */
  marsecLevel: PplanMarsecLevel;
  /** Manual pilot-library port ids when Home names do not match. */
  libraryDepPortId: string;
  libraryArrPortId: string;
  ukc: PplanUkcVoyageBlock;
  /** Loading condition (§1.5 / Bunkers). */
  loading: PplanLoadingCondition;
  /** §1.2 bunker reserve table. */
  bunkerReserve: PplanBunkerReserve;
  /**
   * Working §1.25 waypoint list (synced from ETA Route CSV).
   * Hide/edit here; Generate uses visible rows only.
   */
  waypointList: PplanWaypointListState;
  /** §§1.13–1.18 voyage tables. */
  passage: PplanPassageBlock;
  /** §1.20 precautions at berth, next port. */
  berthPrecautions: PplanBerthPrecautions;
  /** §1.11 four Word lines. */
  contingencyLines: [string, string, string, string];
  /** True after the officer edits a §1.11 line. */
  contingencyManual: boolean;
  /** §1.12 Special Areas, times, statements and measures. */
  environmental: PplanEnvironmental;
  /** Folder for this voyage: sources and the two generated files. */
  outputFolderPath: string;
  /** Plan folder name inside the P.PLAN root. */
  planFolderName: string;
  /** Last imported Condition Summary filename (display only). */
  conditionSummarySourceName: string;
  /** Last dropped Tide tables filename(s). */
  tideTablesSourceName: string;
  /** Arrival-port TotalTide table. This is the §1.21 schedule. */
  tide: PplanTideTable;
  /** Departure-port TotalTide table. Used only for Dep UKC tide height. */
  tideDep: PplanTideTable;
  /** Departure port has no tide table; Dep UKC tide height stays 0. */
  depNoTideTable: boolean;
  /** Arrival port has no tide table; §1.21 stays empty and Arr UKC tide height stays 0. */
  arrNoTideTable: boolean;
  /** §1.24 signature checkboxes. Missing flag means insert the signature. */
  approvalSignatures: PplanApprovalSignatureFlags;
  /** UKC Excel signature checkboxes. Separate from the Voyage Plan lines. */
  ukcApprovalSignatures: PplanApprovalSignatureFlags;
  /** §1.24 signature height and offset for each approval line. */
  approvalSignatureLayouts: PplanApprovalSignatureLayouts;
  /** UKC Excel signature height and offset. Separate from the Voyage Plan lines. */
  ukcApprovalSignatureLayouts: PplanApprovalSignatureLayouts;
  /** Crew chosen for each §1.24 line. Empty id keeps the rank match. */
  approvalCrewIds: PplanApprovalCrewIds;
}

/** Saved voyage plan bound to one Home program snapshot. */
export interface PplanArchiveEntry {
  id: string;
  savedAt: string;
  /** Home snapshot this plan belongs to. */
  snapshotId: string;
  snapshotTitle: string;
  portName: string;
  voyageNumber: string;
  arrivalDate: string;
  draft: PplanVoyageDraft;
  /** ETA working voyage at save time, so the plan reloads with its own route/dates. */
  etaDraft: EtaPlan;
  etaImportedRoute: EtaImportedRoute | null;
}

export interface PplanLibrarySettings {
  vessel: PplanVesselSettings;
  /** Working voyage plan. */
  draft: PplanVoyageDraft;
  /** Saved P.PLAN archives — one plan per bound Home snapshot. */
  archives: PplanArchiveEntry[];
  /** Reusable catalogs for §§1.13–1.18. */
  catalogs: PplanCatalogs;
  /** Saved §1.20 dropdown texts. */
  berthOptionLists: PplanBerthOptionLists;
  /** Saved §1.9 Pilot / Routeing Charts texts. */
  pilotRouteingChartOptions: string[];
  /** Saved §1.12 Special Area and PSSA zones. */
  environmentalZones: PplanEnvironmentalZone[];
  /** Signature size and position saved per crew id. New voyages reuse it. */
  signatureLayoutsByCrewId: import('../utils/pplan-signature-layout.util').PplanSignatureLayoutsByCrewId;
  /** Root folder that holds one subfolder per voyage plan. */
  plansRootPath: string;
}

export function createDefaultPplanPublications(): PplanPublicationsSettings {
  return {
    admiraltySailingDirections: '',
    admiraltyListOfLights: '',
    admiraltyListOfRadioSignals: '',
    navtexAreas: '',
    admiraltyTideTables: '',
    pilotRouteingCharts: 'N/A',
    others: '',
    navareaNote: '',
    weatherRouteing: '',
  };
}

export function createDefaultPplanVesselSettings(): PplanVesselSettings {
  return {
    loaM: '',
    breadthM: '',
    lbpM: '',
    aftDraftToHighestM: '',
    fwAllowanceMm: '',
    positionFixingOpenSeaMin: '60',
    positionFixingCoastalMin: '15',
    positionFixingPilotageMin: '6',
    ukcCsvPresetDepIndex: '',
    ukcCsvPresetSeaIndex: '',
    ukcCsvPresetArrIndex: '',
    publications: createDefaultPplanPublications(),
  };
}

export function createDefaultPplanUkcLegInputs(leg: PplanUkcLeg): PplanUkcLegInputs {
  return {
    speedOrderId: PPLAN_UKC_DEFAULT_SPEED_ORDER[leg],
    maxTransitSpeedKn: '',
    listAllowanceM: '0',
    csvPointIndex: '',
    chartDepthM: '',
    catzoc: 'A1',
    catzocAllowanceM: '',
    tideHeightM: '',
    seaStateAllowanceM: '0',
    masterCorrectionM: '0',
    overheadObstructionM: 'n/a',
    requiredUhcM: '5',
  };
}

export function createDefaultPplanUkcVoyageBlock(): PplanUkcVoyageBlock {
  return {
    draftFwdM: '',
    draftAftM: '',
    displacementT: '',
    densityDep: '',
    densitySea: '1.025',
    densityArr: '',
    legs: {
      dep: createDefaultPplanUkcLegInputs('dep'),
      sea: createDefaultPplanUkcLegInputs('sea'),
      arr: createDefaultPplanUkcLegInputs('arr'),
    },
  };
}

export function createEmptyReportingRow(): PplanReportingRow {
  return { stationName: '', vhfChannel: '', position: '', remarks: '' };
}

export function createEmptyBridgeRow(): PplanBridgeRow {
  return { name: '', position: '', verticalClearance: '', horizontalClearance: '' };
}

export function createEmptyTrafficRow(): PplanTrafficRow {
  return { area: '', description: '' };
}

export function createEmptyNoGoRow(): PplanNoGoRow {
  return { area: '', description: '' };
}

export function createEmptyPilotageRow(): PplanPilotageRow {
  return { fromTo: '', stationName: '', vhfChannel: '', positionOrTime: '' };
}

export function createEmptyAnchorageRow(): PplanAnchorageRow {
  return { name: '', position: '' };
}

export function createEmptyPassageRow<K extends PplanPassageSectionId>(
  section: K,
): PplanPassageRowBySection[K] {
  switch (section) {
    case 'reporting':
      return createEmptyReportingRow() as PplanPassageRowBySection[K];
    case 'bridges':
      return createEmptyBridgeRow() as PplanPassageRowBySection[K];
    case 'traffic':
      return createEmptyTrafficRow() as PplanPassageRowBySection[K];
    case 'noGo':
      return createEmptyNoGoRow() as PplanPassageRowBySection[K];
    case 'pilotage':
      return createEmptyPilotageRow() as PplanPassageRowBySection[K];
    case 'anchorages':
      return createEmptyAnchorageRow() as PplanPassageRowBySection[K];
    default: {
      const _exhaustive: never = section;
      return _exhaustive;
    }
  }
}

export function createDefaultPplanPassage(): PplanPassageBlock {
  return {
    reporting: [],
    bridges: [],
    traffic: [],
    noGo: [],
    pilotage: [],
    anchorages: [],
    minBridgeVerticalClearanceM: '',
  };
}

export function createDefaultPplanCatalogs(): PplanCatalogs {
  return {
    reporting: [],
    bridges: [],
    traffic: [],
    noGo: [],
    pilotage: [],
    anchorages: [],
  };
}

export function createDefaultPplanLoadingCondition(): PplanLoadingCondition {
  return {
    bunkersMt: '',
    heavyFuelT: '',
    marineDieselT: '',
    lubricOilT: '',
    gmCorrectedM: '',
    rollingPeriodS: '',
    rollingPeriodAuto: false,
    rollingAmplitudeDeg: '',
    rollingAmplitudeAuto: false,
    cargoMt: '',
    ballastWaterT: '',
    freshWaterT: '',
    draftMidM: '',
  };
}

export function createDefaultPplanBunkerReserve(): PplanBunkerReserve {
  return {
    activeFuel: 'ls',
    passageKind: 'ocean',
    requiredHs: '',
    requiredLs: '',
    reserveHs: '',
    reserveLs: '',
    robHs: '',
    robLs: '',
  };
}

export function createDefaultPplanApprovalSignatures(): PplanApprovalSignatureFlags {
  return {
    prepared: true,
    master: true,
    chiefOfficer: true,
    secondOfficer: true,
    thirdOfficer: true,
  };
}

export function createDefaultPplanApprovalCrewIds(): PplanApprovalCrewIds {
  return {
    prepared: '',
    master: '',
    chiefOfficer: '',
    secondOfficer: '',
    thirdOfficer: '',
  };
}

export function normalizePplanApprovalCrewIds(raw: unknown): PplanApprovalCrewIds {
  const d = createDefaultPplanApprovalCrewIds();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<PplanApprovalCrewIds>;
  return {
    prepared: String(r.prepared ?? '').trim(),
    master: String(r.master ?? '').trim(),
    chiefOfficer: String(r.chiefOfficer ?? '').trim(),
    secondOfficer: String(r.secondOfficer ?? '').trim(),
    thirdOfficer: String(r.thirdOfficer ?? '').trim(),
  };
}

export const PPLAN_SIGNATURE_HEIGHT_MM = { min: 3, max: 40, default: 7 } as const;
export const PPLAN_SIGNATURE_OFFSET_MM = { min: -50, max: 50, default: 0 } as const;

function clampMm(raw: unknown, fallback: number, min: number, max: number): number {
  const n = typeof raw === 'number' ? raw : Number(String(raw ?? '').replace(',', '.'));
  if (!Number.isFinite(n)) return fallback;
  const rounded = Math.round(n * 10) / 10;
  return Math.min(max, Math.max(min, rounded));
}

export function createDefaultPplanApprovalSignatureLayout(): PplanApprovalSignatureLayout {
  return {
    heightMm: PPLAN_SIGNATURE_HEIGHT_MM.default,
    offsetXMm: PPLAN_SIGNATURE_OFFSET_MM.default,
    offsetYMm: PPLAN_SIGNATURE_OFFSET_MM.default,
  };
}

export function normalizePplanApprovalSignatureLayout(raw: unknown): PplanApprovalSignatureLayout {
  const d = createDefaultPplanApprovalSignatureLayout();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<PplanApprovalSignatureLayout>;
  return {
    heightMm: clampMm(r.heightMm, d.heightMm, PPLAN_SIGNATURE_HEIGHT_MM.min, PPLAN_SIGNATURE_HEIGHT_MM.max),
    offsetXMm: clampMm(r.offsetXMm, d.offsetXMm, PPLAN_SIGNATURE_OFFSET_MM.min, PPLAN_SIGNATURE_OFFSET_MM.max),
    offsetYMm: clampMm(r.offsetYMm, d.offsetYMm, PPLAN_SIGNATURE_OFFSET_MM.min, PPLAN_SIGNATURE_OFFSET_MM.max),
  };
}

export function createDefaultPplanApprovalSignatureLayouts(): PplanApprovalSignatureLayouts {
  return {
    prepared: createDefaultPplanApprovalSignatureLayout(),
    master: createDefaultPplanApprovalSignatureLayout(),
    chiefOfficer: createDefaultPplanApprovalSignatureLayout(),
    secondOfficer: createDefaultPplanApprovalSignatureLayout(),
    thirdOfficer: createDefaultPplanApprovalSignatureLayout(),
  };
}

/** Per-line layouts. A missing line keeps the previous shared layout when one was saved. */
export function normalizePplanApprovalSignatureLayouts(
  raw: unknown,
  legacyShared?: unknown,
): PplanApprovalSignatureLayouts {
  const shared = normalizePplanApprovalSignatureLayout(legacyShared);
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
  const out = createDefaultPplanApprovalSignatureLayouts();
  for (const key of PPLAN_APPROVAL_SIGNATURE_KEYS) {
    out[key] = normalizePplanApprovalSignatureLayout(src && key in src ? src[key] : shared);
  }
  return out;
}

export function normalizePplanApprovalSignatures(raw: unknown): PplanApprovalSignatureFlags {
  const d = createDefaultPplanApprovalSignatures();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<PplanApprovalSignatureFlags>;
  return {
    prepared: r.prepared !== false,
    master: r.master !== false,
    chiefOfficer: r.chiefOfficer !== false,
    secondOfficer: r.secondOfficer !== false,
    thirdOfficer: r.thirdOfficer !== false,
  };
}

export function createDefaultPplanVoyageDraft(): PplanVoyageDraft {
  const now = new Date().toISOString();
  return {
    id: `pplan-${Date.now().toString(36)}`,
    name: '',
    updatedAt: now,
    densityFrom: '',
    densityTo: '',
    marsecLevel: '1',
    libraryDepPortId: '',
    libraryArrPortId: '',
    ukc: createDefaultPplanUkcVoyageBlock(),
    loading: createDefaultPplanLoadingCondition(),
    bunkerReserve: createDefaultPplanBunkerReserve(),
    waypointList: createEmptyPplanWaypointList(),
    passage: createDefaultPplanPassage(),
    berthPrecautions: createDefaultPplanBerthPrecautions(),
    contingencyLines: ['', '', '', ''],
    contingencyManual: false,
    environmental: createDefaultPplanEnvironmental(),
    outputFolderPath: '',
    planFolderName: '',
    conditionSummarySourceName: '',
    tideTablesSourceName: '',
    tide: createEmptyPplanTideTable(),
    tideDep: createEmptyPplanTideTable(),
    depNoTideTable: false,
    arrNoTideTable: false,
    approvalSignatures: createDefaultPplanApprovalSignatures(),
    ukcApprovalSignatures: createDefaultPplanApprovalSignatures(),
    approvalSignatureLayouts: createDefaultPplanApprovalSignatureLayouts(),
    ukcApprovalSignatureLayouts: createDefaultPplanApprovalSignatureLayouts(),
    approvalCrewIds: createDefaultPplanApprovalCrewIds(),
  };
}

export function createDefaultPplanLibrary(): PplanLibrarySettings {
  return {
    vessel: createDefaultPplanVesselSettings(),
    draft: createDefaultPplanVoyageDraft(),
    archives: [],
    catalogs: createDefaultPplanCatalogs(),
    berthOptionLists: createDefaultPplanBerthOptionLists(),
    pilotRouteingChartOptions: createDefaultPplanPilotChartOptions(),
    environmentalZones: createDefaultPplanEnvironmentalZones(),
    signatureLayoutsByCrewId: {},
    plansRootPath: '',
  };
}

function str(raw: unknown, fallback = ''): string {
  return String(raw ?? '').trim() || fallback;
}

function newCatalogId(): string {
  return `pcat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function normalizeReportingRow(raw: unknown): PplanReportingRow {
  const d = createEmptyReportingRow();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<PplanReportingRow>;
  return {
    stationName: str(r.stationName),
    vhfChannel: str(r.vhfChannel),
    position: str(r.position),
    remarks: str(r.remarks),
  };
}

function normalizeBridgeRow(raw: unknown): PplanBridgeRow {
  const d = createEmptyBridgeRow();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<PplanBridgeRow>;
  return {
    name: str(r.name),
    position: str(r.position),
    verticalClearance: str(r.verticalClearance),
    horizontalClearance: str(r.horizontalClearance),
  };
}

function normalizeTrafficRow(raw: unknown): PplanTrafficRow {
  const d = createEmptyTrafficRow();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<PplanTrafficRow>;
  return {
    area: str(r.area),
    description: str(r.description),
  };
}

function normalizeNoGoRow(raw: unknown): PplanNoGoRow {
  const d = createEmptyNoGoRow();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<PplanNoGoRow>;
  return {
    area: str(r.area),
    description: str(r.description),
  };
}

function normalizePilotageRow(raw: unknown): PplanPilotageRow {
  const d = createEmptyPilotageRow();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<PplanPilotageRow>;
  return {
    fromTo: str(r.fromTo),
    stationName: str(r.stationName),
    vhfChannel: str(r.vhfChannel),
    positionOrTime: str(r.positionOrTime),
  };
}

function normalizeAnchorageRow(raw: unknown): PplanAnchorageRow {
  const d = createEmptyAnchorageRow();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<PplanAnchorageRow>;
  return {
    name: str(r.name),
    position: str(r.position),
  };
}

function clampRows<T>(rows: T[], max: number): T[] {
  return rows.slice(0, Math.max(0, max));
}

function normalizeRowList<T>(
  raw: unknown,
  max: number,
  normalizeOne: (item: unknown) => T,
): T[] {
  if (!Array.isArray(raw)) return [];
  return clampRows(raw.map(normalizeOne), max);
}

function normalizeCatalogList<T extends object>(
  raw: unknown,
  normalizeOne: (item: unknown) => T,
): PplanCatalogItem<T>[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    const base = normalizeOne(item);
    const r = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
    return {
      ...base,
      id: str(r['id'], newCatalogId()),
      nearPort: str(r['nearPort']),
      label: str(r['label']),
    };
  });
}

export function normalizePplanPassage(raw: unknown): PplanPassageBlock {
  const d = createDefaultPplanPassage();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<PplanPassageBlock>;
  return {
    reporting: normalizeRowList(r.reporting, PPLAN_PASSAGE_CAPS.reporting, normalizeReportingRow),
    bridges: normalizeRowList(r.bridges, PPLAN_PASSAGE_CAPS.bridges, normalizeBridgeRow),
    traffic: normalizeRowList(r.traffic, PPLAN_PASSAGE_CAPS.traffic, normalizeTrafficRow),
    noGo: normalizeRowList(r.noGo, PPLAN_PASSAGE_CAPS.noGo, normalizeNoGoRow),
    pilotage: normalizeRowList(r.pilotage, PPLAN_PASSAGE_CAPS.pilotage, normalizePilotageRow),
    anchorages: normalizeRowList(
      r.anchorages,
      PPLAN_PASSAGE_CAPS.anchorages,
      normalizeAnchorageRow,
    ),
    minBridgeVerticalClearanceM: str(r.minBridgeVerticalClearanceM),
  };
}

export function normalizePplanCatalogs(raw: unknown): PplanCatalogs {
  const d = createDefaultPplanCatalogs();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return d;
  const r = raw as Partial<PplanCatalogs>;
  return {
    reporting: normalizeCatalogList(r.reporting, normalizeReportingRow),
    bridges: normalizeCatalogList(r.bridges, normalizeBridgeRow),
    traffic: normalizeCatalogList(r.traffic, normalizeTrafficRow),
    noGo: normalizeCatalogList(r.noGo, normalizeNoGoRow),
    pilotage: normalizeCatalogList(r.pilotage, normalizePilotageRow),
    anchorages: normalizeCatalogList(r.anchorages, normalizeAnchorageRow),
  };
}

/** Strip catalog metadata → voyage row fields only. */
export function passageRowFromCatalogItem<K extends PplanPassageSectionId>(
  section: K,
  item: PplanCatalogItem<PplanPassageRowBySection[K]>,
): PplanPassageRowBySection[K] {
  const { id: _id, nearPort: _np, label: _lb, ...rest } = item;
  return { ...createEmptyPassageRow(section), ...rest };
}

function normalizePublications(raw: unknown): PplanPublicationsSettings {
  const d = createDefaultPplanPublications();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<PplanPublicationsSettings>;
  const wr = String(r.weatherRouteing ?? '').trim();
  return {
    admiraltySailingDirections: str(r.admiraltySailingDirections),
    admiraltyListOfLights: str(r.admiraltyListOfLights),
    admiraltyListOfRadioSignals: str(r.admiraltyListOfRadioSignals),
    navtexAreas: str(r.navtexAreas),
    admiraltyTideTables: str(r.admiraltyTideTables),
    pilotRouteingCharts: pplanPilotChartValue(r.pilotRouteingCharts),
    others: str(r.others),
    navareaNote: str(r.navareaNote),
    weatherRouteing:
      wr === 'available' || wr === 'not available' ? wr : '',
  };
}

function normalizeVessel(raw: unknown): PplanVesselSettings {
  const d = createDefaultPplanVesselSettings();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<PplanVesselSettings>;
  return {
    loaM: str(r.loaM),
    breadthM: str(r.breadthM),
    lbpM: str(r.lbpM),
    aftDraftToHighestM: str(r.aftDraftToHighestM),
    fwAllowanceMm: str(r.fwAllowanceMm),
    positionFixingOpenSeaMin: str(r.positionFixingOpenSeaMin, d.positionFixingOpenSeaMin),
    positionFixingCoastalMin: str(r.positionFixingCoastalMin, d.positionFixingCoastalMin),
    positionFixingPilotageMin: str(r.positionFixingPilotageMin, d.positionFixingPilotageMin),
    ukcCsvPresetDepIndex: str(r.ukcCsvPresetDepIndex),
    ukcCsvPresetSeaIndex: str(r.ukcCsvPresetSeaIndex),
    ukcCsvPresetArrIndex: str(r.ukcCsvPresetArrIndex),
    publications: normalizePublications(r.publications),
  };
}

function normalizeSpeedOrderId(raw: unknown, fallback: ShipSpeedOrderId): ShipSpeedOrderId | '' {
  const id = String(raw ?? '').trim();
  if (!id) return fallback;
  if ((SHIP_SPEED_ORDER_IDS as readonly string[]).includes(id)) return id as ShipSpeedOrderId;
  return fallback;
}

function normalizeUkcLeg(raw: unknown, leg: PplanUkcLeg): PplanUkcLegInputs {
  const d = createDefaultPplanUkcLegInputs(leg);
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<PplanUkcLegInputs>;
  return {
    speedOrderId: normalizeSpeedOrderId(r.speedOrderId, PPLAN_UKC_DEFAULT_SPEED_ORDER[leg]),
    maxTransitSpeedKn: str(r.maxTransitSpeedKn),
    listAllowanceM: str(r.listAllowanceM, d.listAllowanceM),
    csvPointIndex: str(r.csvPointIndex),
    chartDepthM: str(r.chartDepthM),
    catzoc: normalizePplanCatzocCode(r.catzoc),
    catzocAllowanceM: str(r.catzocAllowanceM),
    tideHeightM: str(r.tideHeightM),
    seaStateAllowanceM: str(r.seaStateAllowanceM, d.seaStateAllowanceM),
    masterCorrectionM: str(r.masterCorrectionM, d.masterCorrectionM),
    overheadObstructionM: str(r.overheadObstructionM, d.overheadObstructionM),
    requiredUhcM: str(r.requiredUhcM, d.requiredUhcM),
  };
}

function normalizeUkc(raw: unknown): PplanUkcVoyageBlock {
  const d = createDefaultPplanUkcVoyageBlock();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<PplanUkcVoyageBlock> & { legs?: Partial<Record<PplanUkcLeg, unknown>> };
  return {
    draftFwdM: str(r.draftFwdM),
    draftAftM: str(r.draftAftM),
    displacementT: str(r.displacementT),
    densityDep: str(r.densityDep),
    densitySea: str(r.densitySea, d.densitySea),
    densityArr: str(r.densityArr),
    legs: {
      dep: normalizeUkcLeg(r.legs?.dep, 'dep'),
      sea: normalizeUkcLeg(r.legs?.sea, 'sea'),
      arr: normalizeUkcLeg(r.legs?.arr, 'arr'),
    },
  };
}

function normalizeBunkerReserve(raw: unknown): PplanBunkerReserve {
  const d = createDefaultPplanBunkerReserve();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<PplanBunkerReserve>;
  return {
    activeFuel: r.activeFuel === 'hs' ? 'hs' : 'ls',
    passageKind: r.passageKind === 'coastal' ? 'coastal' : 'ocean',
    requiredHs: str(r.requiredHs),
    requiredLs: str(r.requiredLs),
    reserveHs: str(r.reserveHs),
    reserveLs: str(r.reserveLs),
    robHs: str(r.robHs),
    robLs: str(r.robLs),
  };
}

function normalizeLoading(raw: unknown): PplanLoadingCondition {
  const d = createDefaultPplanLoadingCondition();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<PplanLoadingCondition>;
  return {
    bunkersMt: str(r.bunkersMt),
    heavyFuelT: str(r.heavyFuelT),
    marineDieselT: str(r.marineDieselT),
    lubricOilT: str(r.lubricOilT),
    gmCorrectedM: str(r.gmCorrectedM),
    rollingPeriodS: str(r.rollingPeriodS),
    rollingPeriodAuto: r.rollingPeriodAuto === true,
    rollingAmplitudeDeg: str(r.rollingAmplitudeDeg),
    rollingAmplitudeAuto: r.rollingAmplitudeAuto === true,
    cargoMt: str(r.cargoMt),
    ballastWaterT: str(r.ballastWaterT),
    freshWaterT: str(r.freshWaterT),
    draftMidM: str(r.draftMidM),
  };
}

function normalizeDraft(raw: unknown): PplanVoyageDraft {
  const d = createDefaultPplanVoyageDraft();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<PplanVoyageDraft> & { approvalSignatureLayout?: unknown };
  return {
    id: str(r.id, d.id),
    name: str(r.name),
    updatedAt: str(r.updatedAt, d.updatedAt),
    densityFrom: str(r.densityFrom),
    densityTo: str(r.densityTo),
    marsecLevel: normalizePplanMarsecLevel(r.marsecLevel),
    libraryDepPortId: str(r.libraryDepPortId),
    libraryArrPortId: str(r.libraryArrPortId),
    ukc: normalizeUkc(r.ukc),
    loading: normalizeLoading(r.loading),
    bunkerReserve: normalizeBunkerReserve(r.bunkerReserve),
    waypointList: normalizePplanWaypointList(r.waypointList),
    passage: normalizePplanPassage(r.passage),
    berthPrecautions: normalizePplanBerthPrecautions(r.berthPrecautions),
    contingencyLines: normalizePplanContingencyLines(r.contingencyLines),
    contingencyManual: r.contingencyManual === true,
    environmental: normalizePplanEnvironmental(r.environmental),
    outputFolderPath: str(r.outputFolderPath),
    planFolderName: str(r.planFolderName),
    conditionSummarySourceName: str(r.conditionSummarySourceName),
    tideTablesSourceName: str(r.tideTablesSourceName),
    tide: normalizePplanTideTable(r.tide),
    tideDep: normalizePplanTideTable(r.tideDep),
    depNoTideTable: r.depNoTideTable === true,
    arrNoTideTable: r.arrNoTideTable === true,
    approvalSignatures: normalizePplanApprovalSignatures(r.approvalSignatures),
    ukcApprovalSignatures: normalizePplanApprovalSignatures(
      r.ukcApprovalSignatures ?? r.approvalSignatures,
    ),
    approvalSignatureLayouts: normalizePplanApprovalSignatureLayouts(
      r.approvalSignatureLayouts,
      r.approvalSignatureLayout,
    ),
    ukcApprovalSignatureLayouts: normalizePplanApprovalSignatureLayouts(
      r.ukcApprovalSignatureLayouts ??
        normalizePplanApprovalSignatureLayouts(
          r.approvalSignatureLayouts,
          r.approvalSignatureLayout,
        ),
    ),
    approvalCrewIds: normalizePplanApprovalCrewIds(r.approvalCrewIds),
  };
}

function normalizePplanArchives(raw: unknown): PplanArchiveEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: PplanArchiveEntry[] = [];
  const seenSnapshots = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Partial<PplanArchiveEntry>;
    const snapshotId = str(r.snapshotId);
    if (!snapshotId || seenSnapshots.has(snapshotId)) continue;
    seenSnapshots.add(snapshotId);
    const etaLib = normalizeEtaLibrary({
      draft: r.etaDraft,
      importedRoute: r.etaImportedRoute,
    });
    out.push({
      id: str(r.id) || `pplan-arc-${snapshotId}`,
      savedAt: str(r.savedAt) || new Date().toISOString(),
      snapshotId,
      snapshotTitle: str(r.snapshotTitle),
      portName: str(r.portName),
      voyageNumber: str(r.voyageNumber),
      arrivalDate: str(r.arrivalDate),
      draft: normalizeDraft(r.draft),
      etaDraft: etaLib.draft,
      etaImportedRoute: etaLib.importedRoute,
    });
  }
  return out.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export function normalizePplanLibrary(raw: unknown): PplanLibrarySettings {
  const defaults = createDefaultPplanLibrary();
  if (!raw || typeof raw !== 'object') return defaults;
  const r = raw as Partial<PplanLibrarySettings>;
  const vessel = normalizeVessel(r.vessel);
  return {
    vessel,
    draft: normalizeDraft(r.draft),
    archives: normalizePplanArchives(r.archives),
    catalogs: normalizePplanCatalogs(r.catalogs),
    berthOptionLists: normalizePplanBerthOptionLists(r.berthOptionLists),
    pilotRouteingChartOptions: normalizePplanPilotChartOptions(
      r.pilotRouteingChartOptions,
      vessel.publications.pilotRouteingCharts,
    ),
    environmentalZones: normalizePplanEnvironmentalZones(r.environmentalZones),
    signatureLayoutsByCrewId: normalizePplanSignatureLayoutsByCrewId(r.signatureLayoutsByCrewId),
    plansRootPath: str(r.plansRootPath),
  };
}
