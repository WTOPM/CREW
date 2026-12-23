import { parseValidityRange } from '../utils/date.util';
import { PassengerMember, PaxArrFormSettings } from './passenger.models';
import type { DocumentOverlayPrefs, ShipAssetsMeta } from './document-overlay.models';
import {
  createDefaultDocumentOverlayPrefs,
  createEmptyShipAssetsMeta,
} from './document-overlay.models';
import type {
  CrewEffectForm02Settings,
  CrewEffectForm03Settings,
  CrewEffectFormSettings,
} from './crew-effect.models';
import {
  createDefaultCrewEffectForm,
  createDefaultCrewEffectForm02,
  createDefaultCrewEffectForm03,
} from './crew-effect.models';
import type { NilListFormSettings } from './nil-list.models';
import { createDefaultNilListForm } from './nil-list.models';
import type { ShipMoneyFormSettings } from './ship-money.models';
import { createDefaultShipMoneyForm } from './ship-money.models';
import type { CashAdvanceFormSettings } from './cash-advance.models';
import { createDefaultCashAdvanceForm } from './cash-advance.models';
import type { CrewMoneyListFormSettings } from './crew-money-list.models';
import { createDefaultCrewMoneyListForm } from './crew-money-list.models';
import type { NarcoticListFormSettings } from './narcotic-list.models';
import { createDefaultNarcoticListForm } from './narcotic-list.models';
import type { DgLibrarySettings } from './dg-manifest.models';
import type { ShipStoresFormSettings } from './ship-stores.models';
import { createDefaultShipStoresForm } from './ship-stores.models';

export type {
  DocumentOverlayPrefs,
  DocumentOverlayId,
  CrewListDocumentPrefs,
  CrewListTypeId,
  DocumentStampOptions,
  CrewEffectStampOptions,
  ShipAssetsMeta,
  ShipAssetKind,
} from './document-overlay.models';
export {
  createDefaultCrewListPrefs,
  createDefaultDocumentOverlayPrefs,
  CREW_LIST_TYPE_LABELS,
  CREW_LIST_TYPE_IDS,
  normalizeCrewListType,
  createEmptyShipAssetsMeta,
  DOCUMENT_OVERLAY_LABELS,
} from './document-overlay.models';

export interface PortTerminal {
  /** Short code, e.g. EGH */
  abbrev: string;
  /** Full name, e.g. Eurogate Terminal Hamburg */
  name: string;
}

export interface Port {
  name: string;
  code: string;
  /** Country name for Port of Call form (e.g. ITALY). */
  country?: string;
  /** Optional IANA timezone (e.g. Europe/Rome) for ETA UTC autofill. */
  timeZone?: string;
  /** Optional terminals at this port (user-managed; not used elsewhere yet). */
  terminals?: PortTerminal[];
}

export const DEFAULT_RANKS = [
  'Master',
  'Ch.Off',
  '2nd Off',
  'Ch.Eng',
  '2nd Eng',
  'A/B',
  'O/S',
  'Wiper',
  'Cook',
  'Dcad',
];

export const DEFAULT_NATIONALITIES = [
  'Cyprus',
  'Ukraine',
  'Philippines',
  'Russia',
  'Georgia',
  'India',
  'Romania',
  'Bulgaria',
  'Poland',
  'Turkey',
];

export interface ShipInfo {
  name: string;
  callSign: string;
  nationality: string;
  homeport: string;
  imoNo: string;
  type: string;
  charterer: string;
  voyageNumber: string;
  sanitationCertificateNo: string;
  sanitationCertificateIssuedAt: string;
  sanitationCertificateIssueDate: string;
  waterTestPort: string;
  waterTestDate: string;
  grossTonnage: string;
  netTonnage: string;
  /** Height keel → mast top, metres (Airdraft / canal clearance). */
  heightKeelToMastTop: string;
  /** Moulded depth, metres. */
  mouldedDepth: string;
  /** Present draft forward, metres. */
  draftFore: string;
  /** Present draft aft, metres. */
  draftAft: string;
  dateOfArrival: string;
  dateOfDeparture: string;
  portOfCall: string;
  lastPortOfCall: string;
  nextPortOfCall: string;
  /** Ship Security Officer — if empty, resolved from crew (SSO rank, else Ch.Off). */
  shipSecurityOfficer: string;
  /** International Ship Security Certificate — issue date (ISO). */
  isscIssueDate: string;
  /** ISSC expiry date (ISO). */
  isscExpiryDate: string;
  /** ISSC issued by (Recognized Security Organization), e.g. BV. */
  isscIssuedByRso: string;
  /** Present ship MARSEC level (1–3); PDF shows digit after “1 (one)”. */
  presentMarsecLevel: string;
}

/**
 * Select / date fields that used to force an immediate disk write.
 * Kept for reference; Home now keeps all ship edits in memory until
 * Save / Done / Quit (see shipFieldPersistNotify).
 */
export const SHIP_FIELDS_SAVED_ON_CHANGE: readonly (keyof ShipInfo)[] = [
  'lastPortOfCall',
  'portOfCall',
  'nextPortOfCall',
  'dateOfArrival',
  'dateOfDeparture',
  'sanitationCertificateIssuedAt',
  'sanitationCertificateIssueDate',
  'waterTestPort',
  'waterTestDate',
  'isscIssueDate',
  'isscExpiryDate',
] as const;

/** Human-readable toast when a ship field is saved. */
export const SHIP_FIELD_UPDATED_MESSAGES: Partial<Record<keyof ShipInfo, string>> = {
  name: 'Ship name updated',
  callSign: 'Call sign updated',
  nationality: 'Ship nationality updated',
  homeport: 'Home port updated',
  imoNo: 'IMO number updated',
  type: 'Ship type updated',
  charterer: 'Charterer updated',
  voyageNumber: 'Voyage number updated',
  lastPortOfCall: 'Last port of call updated',
  portOfCall: 'Port of call updated',
  nextPortOfCall: 'Next port of call updated',
  dateOfArrival: 'Date of arrival updated',
  dateOfDeparture: 'Date of departure updated',
  shipSecurityOfficer: 'Ship security officer updated',
  isscIssueDate: 'ISSC issue date updated',
  isscExpiryDate: 'ISSC expiry date updated',
  isscIssuedByRso: 'ISSC issued by (RSO) updated',
  presentMarsecLevel: 'MARSEC level updated',
  sanitationCertificateNo: 'Sanitation certificate No. updated',
  sanitationCertificateIssuedAt: 'Sanitation certificate port updated',
  sanitationCertificateIssueDate: 'Sanitation certificate date updated',
  waterTestPort: 'Water test port updated',
  waterTestDate: 'Water test date updated',
  grossTonnage: 'Gross tonnage updated',
  netTonnage: 'Net tonnage updated',
  heightKeelToMastTop: 'Height (keel–mast) updated',
  mouldedDepth: 'Moulded depth updated',
  draftFore: 'Draft fore updated',
  draftAft: 'Draft aft updated',
};

export function shipFieldUpdatedMessage(field: keyof ShipInfo): string {
  return SHIP_FIELD_UPDATED_MESSAGES[field] ?? 'Ship data updated';
}

/** Home ship fields: always memory-only (flush on Save / tab / close). */
export function shipFieldPersistNotify(_field: keyof ShipInfo): 'memory' {
  return 'memory';
}

export type PersonGender = 'MALE' | 'FEMALE';

export function normalizePersonGender(value: unknown): PersonGender | '' {
  const v = String(value ?? '')
    .trim()
    .toUpperCase();
  if (v === 'MALE' || v === 'FEMALE') return v;
  return '';
}

/** Scanned PDF attachments (stored locally; see CrewDocumentService). */
export type CrewDocumentType = 'passport' | 'seamansBook' | 'cyprusPassport';

export const CREW_DOCUMENT_TYPES: readonly {
  id: CrewDocumentType;
  label: string;
  short: string;
}[] = [
  { id: 'passport', label: 'Passport scan', short: 'P' },
  { id: 'seamansBook', label: "Seaman's book scan", short: 'S' },
  { id: 'cyprusPassport', label: 'Cyprus book scan', short: 'CY' },
] as const;

export type CrewDocumentFlags = Partial<Record<CrewDocumentType, boolean>>;

export interface CrewMember {
  id: string;
  familyName: string;
  givenNames: string;
  rank: string;
  gender: PersonGender | '';
  nationality: string;
  dateOfBirth: string;
  placeOfBirth: string;
  passport: string;
  passportPlaceOfIssue: string;
  seamansBook: string;
  seamansBookPlaceOfIssue: string;
  passportIssueDate: string;
  passportExpiryDate: string;
  sbookIssueDate: string;
  sbookExpiryDate: string;
  cyprusSeamansBook: string;
  cyprusIssueDate: string;
  cyprusExpiryDate: string;
  visa: string;
  visaIssueDate: string;
  visaExpiryDate: string;
  joiningDate: string;
  /** Port name (code resolved from ports directory). */
  joiningPort: string;
  /** Cabin number on board (1–999), used by PHONE directory sync. */
  cabin: string;
  /** COVID vaccine medical product name. */
  vaccineMedicalProduct: string;
  /** COVID date of vaccination (ISO date). */
  dateOfVaccination: string;
  /** Yellow Fever date of vaccination (ISO date). */
  dateOfYellowFeverVaccination: string;
  /** Yellow Fever expiry date (ISO) when yellowFeverExpiryIsText is false. */
  yellowFeverExpiryDate: string;
  /** Yellow Fever expiry as free text (e.g. VALIDITY FOR LIFE OF PERSON). */
  yellowFeverExpiryText: string;
  /** When true, yellowFeverExpiryText is used instead of yellowFeverExpiryDate. */
  yellowFeverExpiryIsText: boolean;
  archived: boolean;
  /** Shown on CREW LIST ARRIVAL tab and Arrival PDF. */
  onArrivalList: boolean;
  /** Shown on CREW LIST DEPARTURE tab and Departure PDF. */
  onDepartureList: boolean;
  /** Removed from departure list (departure-side archive); may still be active on arrival. */
  archivedFromDeparture: boolean;
  /** Which PDF scans exist on disk (experimental). */
  documents?: CrewDocumentFlags;
  /** Crew Effect signature image (PNG/JPEG/PDF) for table Signature cell. */
  hasSignature?: boolean;
  signatureFileName?: string;
}

export type CrewListKind = 'arrival' | 'departure';

/** Active crew ids in display order (crew array order unless overridden). */
export function activeCrewListIds(
  crew: readonly CrewMember[],
  list: CrewListKind,
  orderOverride?: readonly string[] | null,
): string[] {
  const activeIds = crew
    .filter((m) => !m.archived && (list === 'arrival' ? m.onArrivalList : m.onDepartureList))
    .map((m) => m.id);
  if (!orderOverride?.length) return activeIds;
  const activeSet = new Set(activeIds);
  const ordered: string[] = [];
  for (const id of orderOverride) {
    if (activeSet.has(id)) {
      ordered.push(id);
      activeSet.delete(id);
    }
  }
  for (const id of activeIds) {
    if (activeSet.has(id)) ordered.push(id);
  }
  return ordered;
}

/** Active crew in Home / PDF list order. */
export function filterActiveCrewList(
  crew: readonly CrewMember[],
  list: CrewListKind,
  orderOverride?: readonly string[] | null,
): CrewMember[] {
  const byId = new Map(crew.map((m) => [m.id, m]));
  return activeCrewListIds(crew, list, orderOverride)
    .map((id) => byId.get(id))
    .filter((m): m is CrewMember => m != null);
}

export function filterActiveCrewListFromData(
  data: Pick<AppData, 'crew' | 'crewArrivalOrder' | 'crewDepartureOrder'>,
  list: CrewListKind,
): CrewMember[] {
  return filterActiveCrewList(
    data.crew,
    list,
    list === 'arrival' ? data.crewArrivalOrder : data.crewDepartureOrder,
  );
}

/** True when the same active members appear on arrival and departure in the same order. */
export function areCrewListsInSync(
  crew: readonly CrewMember[],
  arrivalOrder?: readonly string[] | null,
  departureOrder?: readonly string[] | null,
): boolean {
  const arrivalIds = activeCrewListIds(crew, 'arrival', arrivalOrder);
  const departureIds = activeCrewListIds(crew, 'departure', departureOrder);
  if (arrivalIds.length !== departureIds.length) return false;
  for (let i = 0; i < arrivalIds.length; i++) {
    if (arrivalIds[i] !== departureIds[i]) return false;
  }
  return true;
}

/** Count active members present on only one list (lists diverged). */
export function crewListDiffCounts(crew: readonly CrewMember[]): {
  arrivalOnly: number;
  departureOnly: number;
} {
  let arrivalOnly = 0;
  let departureOnly = 0;
  for (const m of crew) {
    if (m.archived) continue;
    if (m.onArrivalList && !m.onDepartureList) arrivalOnly++;
    else if (m.onDepartureList && !m.onArrivalList) departureOnly++;
  }
  return { arrivalOnly, departureOnly };
}

/** Which list(s) a member is on when arrival and departure diverge. */
export type CrewListMemberDiff = 'arrival-only' | 'departure-only';

export function crewMemberListDiff(member: CrewMember): CrewListMemberDiff | null {
  if (member.archived) return null;
  if (member.onArrivalList && !member.onDepartureList) return 'arrival-only';
  if (member.onDepartureList && !member.onArrivalList) return 'departure-only';
  return null;
}

/** Summary shown before departure → arrival list sync. */
export interface DepartureToArrivalSyncPreview {
  onDeparture: number;
  /** On arrival but not departure — will be moved to archive. */
  arrivalOnlyToArchive: number;
  /** Departure-archive entries merged into arrival archive. */
  departureArchiveMerged: number;
}

/** Summary for FROM ARRIVAL → departure sync. */
export interface ArrivalToDepartureSyncPreview {
  onArrival: number;
  /** Active on departure only — will be moved to archive. */
  departureOnlyToArchive: number;
  /** Extra departure-archive entries merged into arrival archive. */
  departureArchiveMerged: number;
}

/** Field 6 label and row values for crew-list PDF (passport vs seaman's book). */
export const CREW_IDENTITY_PASSPORT = 'Passport';
export const CREW_IDENTITY_SEAMANS_BOOK = "Seaman's Book";

export interface CrewArrFormSettings {
  isArrival: boolean;
  pageNo: number;
  /** Field 6 — type of identity document (Passport, Seaman's Book, …). */
  identityDocumentType: string;
}

/** Home page crew/passenger list chrome: Edit (actions) vs Table (copy cells). */
export type HomeListViewMode = 'edit' | 'table';

/**
 * Copyable / toggleable columns in home Table view (crew).
 * Mirrors Edit crew member fields — no scans / signature images (display-only).
 */
export type HomeCrewTableColumnId =
  | 'index'
  | 'family'
  | 'given'
  | 'rank'
  | 'nationality'
  | 'gender'
  | 'dateOfBirth'
  | 'placeOfBirth'
  | 'phone'
  | 'passport'
  | 'passportPlaceOfIssue'
  | 'passportIssueDate'
  | 'passportExpiryDate'
  | 'seamansBook'
  | 'seamansBookPlaceOfIssue'
  | 'sbookIssueDate'
  | 'sbookExpiryDate'
  | 'cyprusSeamansBook'
  | 'cyprusIssueDate'
  | 'cyprusExpiryDate'
  | 'visa'
  | 'visaIssueDate'
  | 'visaExpiryDate'
  | 'joiningDate'
  | 'joiningPort'
  | 'cabin'
  | 'vaccineMedicalProduct'
  | 'dateOfVaccination'
  | 'dateOfYellowFeverVaccination'
  | 'yellowFeverExpiry';

export const HOME_CREW_TABLE_COLUMN_OPTIONS: readonly {
  id: HomeCrewTableColumnId;
  label: string;
}[] = [
  { id: 'index', label: '#' },
  { id: 'family', label: 'Family Name' },
  { id: 'given', label: 'Given Names' },
  { id: 'rank', label: 'Rank' },
  { id: 'nationality', label: 'Nationality' },
  { id: 'gender', label: 'Gender' },
  { id: 'dateOfBirth', label: 'Date of Birth' },
  { id: 'placeOfBirth', label: 'Place of Birth' },
  { id: 'phone', label: 'Phone' },
  { id: 'passport', label: 'Passport No.' },
  { id: 'passportPlaceOfIssue', label: 'Passport Place of Issue' },
  { id: 'passportIssueDate', label: 'Passport Issue' },
  { id: 'passportExpiryDate', label: 'Passport Expiry' },
  { id: 'seamansBook', label: "S/Book No." },
  { id: 'seamansBookPlaceOfIssue', label: 'S/Book Place of Issue' },
  { id: 'sbookIssueDate', label: 'S/Book Issue' },
  { id: 'sbookExpiryDate', label: 'S/Book Expiry' },
  { id: 'cyprusSeamansBook', label: 'Flag State Book No.' },
  { id: 'cyprusIssueDate', label: 'Flag State Issue' },
  { id: 'cyprusExpiryDate', label: 'Flag State Expiry' },
  { id: 'visa', label: 'Visa / Type' },
  { id: 'visaIssueDate', label: 'Visa Issue' },
  { id: 'visaExpiryDate', label: 'Visa Expiry' },
  { id: 'joiningDate', label: 'Joining Date' },
  { id: 'joiningPort', label: 'Joining Port' },
  { id: 'cabin', label: 'Cabin' },
  { id: 'vaccineMedicalProduct', label: 'COVID Vaccine' },
  { id: 'dateOfVaccination', label: 'COVID Vaccination Date' },
  { id: 'dateOfYellowFeverVaccination', label: 'YF Vaccination Date' },
  { id: 'yellowFeverExpiry', label: 'YF Expiry' },
];

/** Passenger Table view — fields that exist on passengers (+ Rank as constant). */
export const HOME_PAX_TABLE_COLUMN_IDS: readonly HomeCrewTableColumnId[] = [
  'index',
  'family',
  'given',
  'rank',
  'nationality',
  'gender',
  'dateOfBirth',
  'placeOfBirth',
  'phone',
  'passport',
  'passportIssueDate',
  'passportExpiryDate',
];

export const DEFAULT_HOME_CREW_TABLE_COLUMNS: readonly HomeCrewTableColumnId[] = [
  'index',
  'family',
  'given',
  'rank',
  'nationality',
  'passport',
  'joiningDate',
  'joiningPort',
];

/** Columns menu sections (Table view). */
export const HOME_CREW_TABLE_COLUMN_GROUPS: readonly {
  title: string;
  ids: readonly HomeCrewTableColumnId[];
}[] = [
  {
    title: 'Personal',
    ids: [
      'index',
      'family',
      'given',
      'rank',
      'nationality',
      'gender',
      'dateOfBirth',
      'placeOfBirth',
      'phone',
    ],
  },
  {
    title: 'Passport',
    ids: ['passport', 'passportPlaceOfIssue', 'passportIssueDate', 'passportExpiryDate'],
  },
  {
    title: "Seaman's book",
    ids: ['seamansBook', 'seamansBookPlaceOfIssue', 'sbookIssueDate', 'sbookExpiryDate'],
  },
  {
    title: 'Flag state book',
    ids: ['cyprusSeamansBook', 'cyprusIssueDate', 'cyprusExpiryDate'],
  },
  {
    title: 'Visa',
    ids: ['visa', 'visaIssueDate', 'visaExpiryDate'],
  },
  {
    title: 'Joining',
    ids: ['joiningDate', 'joiningPort', 'cabin'],
  },
  {
    title: 'Vaccination',
    ids: [
      'vaccineMedicalProduct',
      'dateOfVaccination',
      'dateOfYellowFeverVaccination',
      'yellowFeverExpiry',
    ],
  },
];

export interface HomeListViewSettings {
  mode: HomeListViewMode;
  /** Visible columns in Table mode (crew lists). */
  crewTableColumns: HomeCrewTableColumnId[];
}

export function createDefaultHomeListViewSettings(): HomeListViewSettings {
  return {
    mode: 'edit',
    crewTableColumns: [...DEFAULT_HOME_CREW_TABLE_COLUMNS],
  };
}

export function normalizeHomeListViewSettings(
  raw?: Partial<HomeListViewSettings> | null,
): HomeListViewSettings {
  const defaults = createDefaultHomeListViewSettings();
  if (!raw) return defaults;
  const allowed = new Set(HOME_CREW_TABLE_COLUMN_OPTIONS.map((c) => c.id));
  const cols = (raw.crewTableColumns ?? defaults.crewTableColumns)
    .map((id) => String(id).trim() as HomeCrewTableColumnId)
    .filter((id) => allowed.has(id));
  return {
    mode: raw.mode === 'table' ? 'table' : 'edit',
    crewTableColumns: cols.length ? [...new Set(cols)] : [...defaults.crewTableColumns],
  };
}

/** MARSEC / SEC. LVL. per port call (1–3). */
export type PortSecLvl = '1' | '2' | '3';

export const PORT_SEC_LVL_OPTIONS: readonly PortSecLvl[] = ['1', '2', '3'];

export function normalizePortSecLvl(raw: unknown): PortSecLvl {
  const s = String(raw ?? '1').trim();
  if (s === '2' || s === '3') return s;
  return '1';
}

export interface PortCallHistoryEntry {
  id: string;
  portName: string;
  country: string;
  arrivalDate: string;
  arrivalTime: string;
  departureDate: string;
  departureTime: string;
  /** Per-port security level for Security / SSO-0108 PDFs. */
  secLvl: PortSecLvl;
}

/** Which port document Port Settings is editing. */
export type PortSettingsDocId = 'portOfCall' | 'portsOfCall' | 'sso0108';

export const PORT_SETTINGS_DOC_IDS: readonly PortSettingsDocId[] = [
  'portOfCall',
  'portsOfCall',
  'sso0108',
];

/** Base name without order prefix. */
export const PORT_SETTINGS_DOC_NAMES: Record<PortSettingsDocId, string> = {
  portOfCall: 'Port of Call',
  portsOfCall: 'Port of Call - Security',
  sso0108: 'Port of Call - SSO-0108',
};

export function portSettingsDocOrderNo(id: PortSettingsDocId): string {
  const index = PORT_SETTINGS_DOC_IDS.indexOf(id);
  return String(index + 1).padStart(2, '0');
}

/** Full label with order prefix (e.g. «01 - Port of Call»). */
export const PORT_SETTINGS_DOC_LABELS: Record<PortSettingsDocId, string> = Object.fromEntries(
  PORT_SETTINGS_DOC_IDS.map((id) => [
    id,
    `${portSettingsDocOrderNo(id)} - ${PORT_SETTINGS_DOC_NAMES[id]}`,
  ]),
) as Record<PortSettingsDocId, string>;

export const PORT_SETTINGS_DOC_PARAM = 'portSettingsDoc';

export function normalizePortSettingsDocId(raw: unknown): PortSettingsDocId {
  if (raw === 'portsOfCall' || raw === 'sso0108') return raw;
  return 'portOfCall';
}

/** Which Ship Stores form Ship Stores settings is editing. */
export type ShipStoresDocId = 'shipStores' | 'shipStores02' | 'shipStores03';

export const SHIP_STORES_DOC_IDS: readonly ShipStoresDocId[] = [
  'shipStores',
  'shipStores02',
  'shipStores03',
];

export const SHIP_STORES_DOC_NAMES: Record<ShipStoresDocId, string> = {
  shipStores: 'Ship Stores - Short',
  shipStores02: 'Ship Stores - Long',
  shipStores03: 'Ship Stores - Germany',
};

export function shipStoresDocOrderNo(id: ShipStoresDocId): string {
  const index = SHIP_STORES_DOC_IDS.indexOf(id);
  return String(index + 1).padStart(2, '0');
}

export const SHIP_STORES_DOC_LABELS: Record<ShipStoresDocId, string> = Object.fromEntries(
  SHIP_STORES_DOC_IDS.map((id) => [
    id,
    `${shipStoresDocOrderNo(id)} - ${SHIP_STORES_DOC_NAMES[id]}`,
  ]),
) as Record<ShipStoresDocId, string>;

export const SHIP_STORES_SETTINGS_DOC_PARAM = 'shipStoresSettingsDoc';

export function normalizeShipStoresDocId(raw: unknown): ShipStoresDocId {
  if (raw === 'shipStores03') return 'shipStores03';
  if (raw === 'shipStores02') return 'shipStores02';
  return 'shipStores';
}

export function shipStoresFormField(
  id: ShipStoresDocId,
): 'shipStoresForm' | 'shipStoresForm02' | 'shipStoresForm03' {
  if (id === 'shipStores03') return 'shipStoresForm03';
  if (id === 'shipStores02') return 'shipStoresForm02';
  return 'shipStoresForm';
}

/** Which Crew Effect form settings is editing. */
export type CrewEffectDocId = 'crewEffect' | 'crewEffect02' | 'crewEffect03';

export const CREW_EFFECT_DOC_IDS: readonly CrewEffectDocId[] = [
  'crewEffect',
  'crewEffect02',
  'crewEffect03',
];

export const CREW_EFFECT_DOC_NAMES: Record<CrewEffectDocId, string> = {
  crewEffect: 'Crew Effect',
  crewEffect02: 'Crew Effect',
  crewEffect03: 'Crew Effect - Germany',
};

export function crewEffectDocOrderNo(id: CrewEffectDocId): string {
  const index = CREW_EFFECT_DOC_IDS.indexOf(id);
  return String(index + 1).padStart(2, '0');
}

export const CREW_EFFECT_DOC_LABELS: Record<CrewEffectDocId, string> = Object.fromEntries(
  CREW_EFFECT_DOC_IDS.map((id) => [
    id,
    `${crewEffectDocOrderNo(id)} - ${CREW_EFFECT_DOC_NAMES[id]}`,
  ]),
) as Record<CrewEffectDocId, string>;

export function normalizeCrewEffectDocId(raw: unknown): CrewEffectDocId {
  if (raw === 'crewEffect03') return 'crewEffect03';
  if (raw === 'crewEffect02') return 'crewEffect02';
  return 'crewEffect';
}

export function crewEffectFormField(
  id: CrewEffectDocId,
): 'crewEffectForm' | 'crewEffectForm02' | 'crewEffectForm03' {
  if (id === 'crewEffect03') return 'crewEffectForm03';
  if (id === 'crewEffect02') return 'crewEffectForm02';
  return 'crewEffectForm';
}

export interface PortOfCallSettings {
  /** How many latest port calls to print in the PDF (pages of 11 rows each). */
  pdfRowCount: number;
  /** Last selected document in Port Settings. */
  settingsDocId: PortSettingsDocId;
}

export interface AppData {
  ship: ShipInfo;
  /** Vessel telegraph / sea-speed table (Settings) — independent of Home voyage snapshots. */
  shipSpeeds: import('./ship-speeds.models').ShipSpeedTable;
  /** ME RPM → FO mt/h chart points. Intermediate RPM is interpolated. */
  shipFoCurve: import('./ship-speeds.models').ShipFoCurveRow[];
  crew: CrewMember[];
  /** Home/PDF arrival order when lists diverge (member ids). */
  crewArrivalOrder?: string[];
  /** Home/PDF departure order when lists diverge (member ids). */
  crewDepartureOrder?: string[];
  crewArr: CrewArrFormSettings;
  /** Home page list display: Edit vs Table (cell copy) + column visibility. */
  homeListView?: HomeListViewSettings;
  passengers: PassengerMember[];
  /** Home/PDF passenger arrival order when lists diverge. */
  passengerArrivalOrder?: string[];
  /** Home/PDF passenger departure order when lists diverge. */
  passengerDepartureOrder?: string[];
  paxArr: PaxArrFormSettings;
  ports: Port[];
  ranks: string[];
  nationalities: string[];
  portCallHistory: PortCallHistoryEntry[];
  portOfCall: PortOfCallSettings;
  /** Last selected document in Ship Stores settings. */
  shipStoresSettingsDocId?: ShipStoresDocId;
  /** Ship Stores 01 — table (articles, quantities, place of storage). */
  shipStoresForm: ShipStoresFormSettings;
  /** Ship Stores 02 — separate table data (123.pdf). */
  shipStoresForm02: ShipStoresFormSettings;
  /** Ship Stores 03 — Germany. */
  shipStoresForm03: ShipStoresFormSettings;
  /** Crew Effect 01 (IMO Crew's Effects Declaration). */
  crewEffectForm: CrewEffectFormSettings;
  /** Crew Effect 02 — IMO (123.pdf). */
  crewEffectForm02: CrewEffectForm02Settings;
  /** Crew Effect 03 — Germany. */
  crewEffectForm03: CrewEffectForm03Settings;
  /** NIL List — selectable phrases. */
  nilListForm: NilListFormSettings;
  /** Ship Money — amount & currency rows. */
  shipMoneyForm: ShipMoneyFormSettings;
  cashAdvanceForm: CashAdvanceFormSettings;
  crewMoneyListForm: CrewMoneyListFormSettings;
  narcoticListForm: NarcoticListFormSettings;
  /** Dangerous Goods — library of manifests grouped by container. */
  dgLibrary: DgLibrarySettings;
  /** IMDG UN number reference — bundled baseline or a list imported from chapter 3.2. */
  dgUnReference: import('./dg-un-reference.models').DgUnReferenceLibrary;
  /** EmS Guide fire / spillage schedule → page tables (bundled or imported PDFs). */
  dgEmsReference: import('./dg-ems-reference.models').DgEmsReferenceLibrary;
  /** Reefer containers — monitoring log inventory. */
  reeferLibrary: import('./reefer.models').ReeferLibrarySettings;
  /** ETA voyage calculator — saved plans and working draft. */
  etaLibrary: import('./eta.models').EtaLibrarySettings;
  /** Passage plan / UKC working library — independent of Home voyage snapshots. */
  pplanLibrary: import('./pplan.models').PplanLibrarySettings;
  /** Fuel log from FO-VPC / SHAPOLI Excel (VPS report prep). */
  fuelLibrary: import('./fuel.models').FuelLibrarySettings;
  /** A&D report workspace (folder + draft under Fuel → A&D). */
  adWorkspace: import('./a-and-d.models').AdWorkspace;
  /** Cabin / phone directory from CREW CABIN PHONE.xlsx (editable + write-back). */
  phoneLibrary: import('./phone.models').PhoneLibrarySettings;
  /** Departure Cargo Report (DEP REP.xlsx) path + TOTAL CARGO. */
  depRepLibrary: import('./dep-rep.models').DepRepLibrarySettings;
  /** Home Save/Load snapshots — shared via crew-data.json (not browser localStorage). */
  appSnapshots: import('./app-snapshot.models').AppSnapshotEntry[];
  /** DG page Save/Load snapshots — shared via crew-data.json. */
  dgPageArchives: import('./dg-page-archive.models').DgPageSnapshot[];
  /** Reefer page Save/Load snapshots — shared via crew-data.json. */
  reeferPageArchives: import('./reefer-page-archive.models').ReeferPageSnapshot[];
  documentOverlay: DocumentOverlayPrefs;
  shipAssets: ShipAssetsMeta;
  /** Where generated PDFs are written when "save to folder" is enabled. */
  outputSettings: OutputSettings;
  /** Per-port document packages for batch open/print. */
  printPackages: PortPackage[];
  /** User-uploaded static PDFs (e.g. Ship's Particulars), selectable in packages. */
  customDocuments: CustomDocument[];
  seedVersion?: number;
}

/** A user-uploaded PDF stored inline (base64). Named from its file name. */
export interface CustomDocument {
  id: string;
  name: string;
  dataBase64: string;
}

export function createDefaultCustomDocuments(): CustomDocument[] {
  return [];
}

/** Tabs that keep their own save-folder history (ETA / Settings have no output bar). */
export type OutputFolderSection = 'home' | 'dg' | 'reefer';

export const OUTPUT_FOLDER_SECTIONS: OutputFolderSection[] = ['home', 'dg', 'reefer'];

/** Per-tab save-to-folder prefs (last 5 paths + ON/OFF). */
export interface OutputFolderPrefs {
  saveToFolder: boolean;
  activePath: string;
  savedPaths: string[];
}

export function createDefaultOutputFolderPrefs(): OutputFolderPrefs {
  return { saveToFolder: false, activePath: '', savedPaths: [] };
}

/** Header "save to folder" preferences for generated PDFs. */
export interface OutputSettings {
  /**
   * Mirrored from `bySection.home` after normalize (legacy flat fields).
   * Prefer `bySection` for Home / DG / Reefer.
   */
  saveToFolder: boolean;
  activePath: string;
  savedPaths: string[];
  /** Selected printer (Electron silent printing); empty = system default. */
  printerName: string;
  /** Independent last-5 paths + ON flag for Home, DG, and Reefer. */
  bySection: Record<OutputFolderSection, OutputFolderPrefs>;
}

export function createDefaultOutputSettings(): OutputSettings {
  return {
    saveToFolder: false,
    activePath: '',
    savedPaths: [],
    printerName: '',
    bySection: {
      home: createDefaultOutputFolderPrefs(),
      dg: createDefaultOutputFolderPrefs(),
      reefer: createDefaultOutputFolderPrefs(),
    },
  };
}

/** One document choice within an authority. */
export interface PortPackageItem {
  documentId: string;
  copies: number;
}

/** A receiving authority at a port (e.g. Immigration, Customs) with its documents. */
export interface PortAuthority {
  name: string;
  items: PortPackageItem[];
  /** When false, excluded from Print all in the top bar. Open all still includes this authority. */
  includeInPrint?: boolean;
}

/** All authorities and their documents to open/print for a given port. */
export interface PortPackage {
  port: string;
  authorities: PortAuthority[];
}

export function createDefaultPrintPackages(): PortPackage[] {
  return [];
}

export type {
  CrewEffectForm02Settings,
  CrewEffectForm03Settings,
  CrewEffectFormSettings,
} from './crew-effect.models';
export {
  createDefaultCrewEffectForm,
  createDefaultCrewEffectForm02,
  createDefaultCrewEffectForm03,
} from './crew-effect.models';
export type { NilListFormSettings, NilListPhrase } from './nil-list.models';
export { createDefaultNilListForm } from './nil-list.models';
export type { ShipMoneyFormSettings, ShipMoneyEntry } from './ship-money.models';
export { createDefaultShipMoneyForm } from './ship-money.models';
export type { CashAdvanceFormSettings, CashAdvanceCrewAmounts } from './cash-advance.models';
export { createDefaultCashAdvanceForm, cashAdvanceAmountsFor } from './cash-advance.models';
export type { CrewMoneyListFormSettings, CrewMoneyListCrewAmounts } from './crew-money-list.models';
export { createDefaultCrewMoneyListForm, crewMoneyListAmountsFor } from './crew-money-list.models';
export type { NarcoticListFormSettings, NarcoticMedicineEntry } from './narcotic-list.models';
export { createDefaultNarcoticListForm, createNarcoticMedicineEntry } from './narcotic-list.models';
export type {
  DgLibrarySettings,
  DgManifestDocument,
  DgOnboardContainer,
  DgCargoLine,
} from './dg-manifest.models';
export {
  createDefaultDgLibrary,
  createDgManifestDocument,
  createDgOnboardContainer,
  dgOnboardInventoryStats,
  dgContainerTotalKg,
  sortDgDocuments,
} from './dg-manifest.models';
export type { DgManifestFormSettings, DgManifestRow } from './dg-manifest.models';
export { createDefaultDgManifestForm } from './dg-manifest.models';
export type { ShipStoresFormSettings, ShipStoresRow } from './ship-stores.models';
export {
  SHIP_STORES_02_ROW_COUNT,
  SHIP_STORES_03_ROW_COUNT,
  SHIP_STORES_ROW_COUNT,
  createDefaultShipStoresForm,
  createDefaultShipStoresForm02,
  createDefaultShipStoresForm03,
  formatShipStoresQuantityText,
  formatShipStoresUnitText,
} from './ship-stores.models';

export function createEmptyShip(): ShipInfo {
  return {
    name: '',
    callSign: '',
    nationality: '',
    homeport: '',
    imoNo: '',
    type: '',
    charterer: '',
    voyageNumber: '',
    sanitationCertificateNo: '',
    sanitationCertificateIssuedAt: '',
    sanitationCertificateIssueDate: '',
    waterTestPort: '',
    waterTestDate: '',
    grossTonnage: '',
    netTonnage: '',
    heightKeelToMastTop: '',
    mouldedDepth: '',
    draftFore: '',
    draftAft: '',
    dateOfArrival: '',
    dateOfDeparture: '',
    portOfCall: '',
    lastPortOfCall: '',
    nextPortOfCall: '',
    shipSecurityOfficer: '',
    isscIssueDate: '',
    isscExpiryDate: '',
    isscIssuedByRso: 'BV',
    presentMarsecLevel: '1',
  };
}

/** Display name for SSO-0108 (e.g. Laurente Artemio Belza). */
export function formatShipSecurityOfficerName(
  member: Pick<CrewMember, 'familyName' | 'givenNames'>,
): string {
  const family = member.familyName?.trim() ?? '';
  const given = member.givenNames?.trim() ?? '';
  if (!family && !given) return '';
  const title = (s: string) =>
    s
      .toLowerCase()
      .split(/\s+/)
      .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
      .join(' ');
  if (family && given) return `${title(family)} ${given}`;
  return title(family || given);
}

export function resolveShipSecurityOfficer(ship: ShipInfo, crew: readonly CrewMember[]): string {
  const manual = ship.shipSecurityOfficer?.trim();
  if (manual) return manual;
  const active = crew.filter((m) => !m.archived);
  const byRank = (r: RegExp) => active.find((m) => r.test(m.rank.trim()));
  const sso = byRank(/security/i) ?? byRank(/^sso$/i);
  if (sso) return formatShipSecurityOfficerName(sso);
  const chOff = active.find((m) => m.rank.trim() === 'Ch.Off');
  if (chOff) return formatShipSecurityOfficerName(chOff);
  return '';
}

export function createEmptyCrewMember(): CrewMember {
  return {
    id: crypto.randomUUID(),
    familyName: '',
    givenNames: '',
    rank: '',
    gender: '',
    nationality: '',
    dateOfBirth: '',
    placeOfBirth: '',
    passport: '',
    passportPlaceOfIssue: '',
    seamansBook: '',
    seamansBookPlaceOfIssue: '',
    passportIssueDate: '',
    passportExpiryDate: '',
    sbookIssueDate: '',
    sbookExpiryDate: '',
    cyprusSeamansBook: '',
    cyprusIssueDate: '',
    cyprusExpiryDate: '',
    visa: '',
    visaIssueDate: '',
    visaExpiryDate: '',
    joiningDate: '',
    joiningPort: '',
    cabin: '',
    vaccineMedicalProduct: '',
    dateOfVaccination: '',
    dateOfYellowFeverVaccination: '',
    yellowFeverExpiryDate: '',
    yellowFeverExpiryText: '',
    yellowFeverExpiryIsText: false,
    archived: false,
    onArrivalList: false,
    onDepartureList: false,
    archivedFromDeparture: false,
    documents: {},
  };
}

export function crewMemberLabel(
  member: Pick<CrewMember, 'familyName' | 'givenNames' | 'rank'>,
): string {
  const name = [member.familyName, member.givenNames].filter(Boolean).join(' ');
  return member.rank ? `${name} — ${member.rank}` : name || 'Unnamed';
}

export function hasCrewDocument(member: CrewMember, type: CrewDocumentType): boolean {
  return !!member.documents?.[type];
}

/** Migrate legacy crew rows (active = arrival list only). */
export function hasCrewSignature(member: CrewMember): boolean {
  return !!member.hasSignature;
}

export function normalizeCrewDocuments(member: CrewMember): CrewMember {
  const raw = member.documents ?? {};
  return {
    ...member,
    documents: {
      passport: !!raw.passport,
      seamansBook: !!raw.seamansBook,
      cyprusPassport: !!raw.cyprusPassport,
    },
  };
}

export function migrateCrewListFlags(member: CrewMember): CrewMember {
  const raw = member as CrewMember & {
    onArrivalList?: boolean;
    onDepartureList?: boolean;
    archivedFromDeparture?: boolean;
  };
  const archivedFromDeparture = !!raw.archivedFromDeparture;
  if (raw.onArrivalList !== undefined && raw.onDepartureList !== undefined) {
    return {
      ...member,
      onArrivalList: !!raw.onArrivalList,
      onDepartureList: !!raw.onDepartureList,
      archivedFromDeparture,
    };
  }
  const onArrival = !member.archived;
  return {
    ...member,
    onArrivalList: onArrival,
    onDepartureList: onArrival,
    archivedFromDeparture,
  };
}

export function createDefaultCrewArrSettings(): CrewArrFormSettings {
  return {
    isArrival: true,
    pageNo: 1,
    identityDocumentType: CREW_IDENTITY_PASSPORT,
  };
}

export function createDefaultPortOfCallSettings(): PortOfCallSettings {
  return { pdfRowCount: 10, settingsDocId: 'portOfCall' };
}

export function createEmptyPortCallEntry(): PortCallHistoryEntry {
  return {
    id: crypto.randomUUID(),
    portName: '',
    country: '',
    arrivalDate: '',
    arrivalTime: '',
    departureDate: '',
    departureTime: '',
    secLvl: '1',
  };
}

export function parseCrewName(full: string): { familyName: string; givenNames: string } {
  const trimmed = full.trim();
  if (!trimmed) return { familyName: '', givenNames: '' };
  const comma = trimmed.indexOf(',');
  if (comma >= 0) {
    return {
      familyName: trimmed.slice(0, comma).trim(),
      givenNames: trimmed.slice(comma + 1).trim(),
    };
  }
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return { familyName: parts[0], givenNames: '' };
  return { familyName: parts[0], givenNames: parts.slice(1).join(' ') };
}

/** IMO crew list format: FAMILY NAME, Given Names */
export function formatCrewListName(
  member: Pick<CrewMember, 'familyName' | 'givenNames'> & { familyNameGivenNames?: string },
): string {
  const family = member.familyName?.trim();
  const given = member.givenNames?.trim();
  if (family && given) return `${family}, ${given}`;
  if (family) return family;
  if (given) return given;
  if (member.familyNameGivenNames) return member.familyNameGivenNames.trim();
  return '';
}

/** IMO crew-list rank order (Master first), then directory extras, then unknown ranks A–Z. */
export function crewRankOrder(
  directoryRanks: readonly string[],
  members: readonly Pick<CrewMember, 'rank'>[],
): string[] {
  const order: string[] = [];
  const seen = new Set<string>();

  const add = (rank: string) => {
    const v = rank.trim();
    if (!v || seen.has(v)) return;
    seen.add(v);
    order.push(v);
  };

  for (const r of directoryRanks) add(r);

  const extra = [...new Set(members.map((m) => m.rank.trim()).filter(Boolean))]
    .filter((r) => !seen.has(r))
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  for (const r of extra) add(r);

  return order;
}

/** Index in crew-list rank order; unknown ranks sort last. */
export function rankSortIndex(rank: string, ranks: readonly string[]): number {
  const idx = ranks.indexOf(rank.trim());
  return idx >= 0 ? idx : ranks.length;
}

/** Sort members Master → … for archive view only (not document PDFs). */
export function sortCrewByRank<T extends Pick<CrewMember, 'rank' | 'familyName' | 'givenNames'>>(
  members: T[],
  ranks: readonly string[],
): T[] {
  return [...members].sort((a, b) => {
    const byRank = rankSortIndex(a.rank, ranks) - rankSortIndex(b.rank, ranks);
    if (byRank !== 0) return byRank;
    const nameA = `${a.familyName} ${a.givenNames}`.trim();
    const nameB = `${b.familyName} ${b.givenNames}`.trim();
    return nameA.localeCompare(nameB, undefined, { sensitivity: 'base' });
  });
}

export function portLabel(port: Port): string {
  return port.code ? `${port.name} (${port.code})` : port.name;
}

export function resolvePortRef(ref: string, ports: Port[] = []): Port | null {
  const v = ref.trim();
  if (!v) return null;
  const lower = v.toLowerCase();
  const byName = ports.find((p) => p.name.toLowerCase() === lower);
  if (byName) return { ...byName };
  const byCode = ports.find((p) => p.code.toLowerCase() === lower);
  if (byCode) return { ...byCode };
  return { name: v, code: '' };
}

/** First name token of a port label (`La Spezia` → `la`, `Bremerhaven, DE` → `bremerhaven`). */
function portCityToken(name: string): string {
  return (
    name
      .toLowerCase()
      .split(/[\s,(/-]/)[0]
      ?.trim() ?? ''
  );
}

/**
 * Match manifest city names (GENOA, MARSEILLE, KLAIPEDA) to the user's port list.
 * Avoids short reverse substrings: `"klaipeda".includes("la")` must not become La Spezia.
 */
export function resolveManifestPortName(ref: string, ports: readonly Port[] = []): string {
  const known = resolveKnownPortName(ref, ports);
  if (known) return known;

  const v = ref.trim().toLowerCase();
  if (!v) return '';

  const byPrefix = ports.find((p) => p.name.toLowerCase().startsWith(v));
  if (byPrefix) return byPrefix.name;

  const byCityToken = ports.find((p) => {
    const city = portCityToken(p.name);
    if (!city || city.length < 3) return false;
    if (city === v) return true;
    // Port "Bremerhaven…" vs manifest "BREMER" / "BREMERHAVEN"
    if (v.length >= 3 && city.startsWith(v)) return true;
    // Manifest longer than city token — require a real prefix (not "la" ⊂ "klaipeda")
    if (city.length >= 5 && v.startsWith(city)) return true;
    return false;
  });
  if (byCityToken) return byCityToken.name;

  const byContains = ports.find((p) => {
    const n = p.name.toLowerCase();
    const c = (p.code ?? '').toLowerCase();
    if (v.length >= 4 && n.includes(v)) return true;
    if (v.length >= 3 && c && c.includes(v)) return true;
    const token = portCityToken(p.name);
    // Only when the port's own token is long enough to be a real city stem.
    if (token.length >= 5 && v.includes(token)) return true;
    return false;
  });
  if (byContains) return byContains.name;

  return '';
}

/** Canonical port name from the user's list, or empty when unknown. */
export function resolveKnownPortName(ref: string, ports: readonly Port[] = []): string {
  const v = ref.trim();
  if (!v) return '';
  const lower = v.toLowerCase();
  const byName = ports.find((p) => p.name.toLowerCase() === lower);
  if (byName) return byName.name;
  const byCode = ports.find((p) => p.code && p.code.toLowerCase() === lower);
  if (byCode) return byCode.name;
  return '';
}

export function portCode(name: string, ports: readonly Port[] = []): string {
  if (!name) return '';
  return ports.find((p) => p.name === name)?.code ?? resolvePortRef(name, [...ports])?.code ?? '';
}

export function portCountry(name: string, ports: Port[]): string {
  if (!name) return '';
  const resolved = ports.find((p) => p.name === name) ?? resolvePortRef(name, ports);
  return resolved?.country?.trim() ?? '';
}

/** Newest port calls first (row 1 = latest visit). */
export function orderPortCallHistoryForPdf(
  history: PortCallHistoryEntry[],
): PortCallHistoryEntry[] {
  return [...history].sort((a, b) => {
    const aKey = a.arrivalDate || a.departureDate || '';
    const bKey = b.arrivalDate || b.departureDate || '';
    return bKey.localeCompare(aKey);
  });
}

/** Split history into PDF pages (11 rows per page; last page may have empty slots). */
export function chunkPortCallHistoryForPdf(
  history: PortCallHistoryEntry[],
  rowsPerPage: number,
): PortCallHistoryEntry[][] {
  const pageSize = Math.max(1, rowsPerPage);
  const ordered = orderPortCallHistoryForPdf(history);
  if (ordered.length === 0) return [[]];
  const pages: PortCallHistoryEntry[][] = [];
  for (let i = 0; i < ordered.length; i += pageSize) {
    pages.push(ordered.slice(i, i + pageSize));
  }
  return pages;
}

/** N newest port calls for PDF (0 = none). */
export function selectPortCallHistoryForPdf(
  history: PortCallHistoryEntry[],
  portCount: number,
): PortCallHistoryEntry[] {
  const limit = Math.max(0, portCount);
  if (limit === 0) return [];
  return orderPortCallHistoryForPdf(history).slice(0, limit);
}

export function formatPortCallPortName(name: string): string {
  return name.trim().toUpperCase();
}

export function normalizePortTerminals(raw: unknown): PortTerminal[] {
  if (!Array.isArray(raw)) return [];
  const out: PortTerminal[] = [];
  const seen = new Set<string>();
  for (const t of raw) {
    const abbrev = String((t as PortTerminal)?.abbrev ?? '').trim();
    const name = String((t as PortTerminal)?.name ?? '').trim();
    if (!abbrev && !name) continue;
    const key = abbrev.toLowerCase() || name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ abbrev, name });
  }
  return out;
}

export function mergePorts(existing: Port[], ...refs: (string | Port | undefined)[]): Port[] {
  const map = new Map<string, Port>();

  for (const p of existing) {
    if (p.name) map.set(p.name.toLowerCase(), { ...p });
  }

  for (const ref of refs) {
    if (!ref) continue;
    if (typeof ref === 'string') {
      const resolved = resolvePortRef(ref, [...map.values()]);
      if (!resolved?.name) continue;
      const key = resolved.name.toLowerCase();
      const prev = map.get(key);
      map.set(key, {
        name: resolved.name,
        code: resolved.code || prev?.code || '',
        country: resolved.country || prev?.country || '',
        ...(resolved.timeZone || prev?.timeZone
          ? { timeZone: resolved.timeZone || prev?.timeZone }
          : {}),
        terminals: normalizePortTerminals(prev?.terminals ?? []),
      });
    } else if (ref.name) {
      const key = ref.name.toLowerCase();
      const prev = map.get(key);
      map.set(key, {
        name: ref.name,
        code: ref.code || prev?.code || '',
        country: ref.country || prev?.country || '',
        ...(ref.timeZone || prev?.timeZone ? { timeZone: ref.timeZone || prev?.timeZone } : {}),
        terminals: normalizePortTerminals(ref.terminals ?? prev?.terminals ?? []),
      });
    }
  }

  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function migratePortsRaw(raw: unknown): Port[] {
  if (!raw || !Array.isArray(raw) || raw.length === 0) return [];
  if (typeof raw[0] === 'object' && raw[0] !== null && 'name' in (raw[0] as Port)) {
    return mergePorts([], ...(raw as Port[]));
  }
  return mergePorts([], ...(raw as string[]));
}

export function migrateCrewMember(
  raw: Partial<CrewMember> & {
    familyNameGivenNames?: string;
    passportValidity?: string;
    sbookValidity?: string;
    cyprusValidity?: string;
    visaValidity?: string;
  },
): CrewMember {
  const base = { ...createEmptyCrewMember(), ...raw };
  if (!base.familyName && !base.givenNames && raw.familyNameGivenNames) {
    const parsed = parseCrewName(raw.familyNameGivenNames);
    base.familyName = parsed.familyName;
    base.givenNames = parsed.givenNames;
  }

  migrateLegacyValidity(base, raw.passportValidity, 'passportIssueDate', 'passportExpiryDate');
  migrateLegacyValidity(base, raw.sbookValidity, 'sbookIssueDate', 'sbookExpiryDate');
  migrateLegacyValidity(base, raw.cyprusValidity, 'cyprusIssueDate', 'cyprusExpiryDate');
  migrateLegacyValidity(base, raw.visaValidity, 'visaIssueDate', 'visaExpiryDate');
  base.gender = normalizePersonGender(base.gender);
  base.yellowFeverExpiryIsText = !!base.yellowFeverExpiryIsText;
  base.cabin = normalizeCrewCabin(base.cabin);

  return base;
}

/** Cabin as digits 1–999 (empty if unset / invalid). */
export function normalizeCrewCabin(raw: unknown): string {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (!digits) return '';
  const n = Number(digits);
  if (!Number.isFinite(n) || n < 1 || n > 999) return '';
  return String(n);
}

function migrateLegacyValidity(
  member: CrewMember,
  legacy: string | undefined,
  issueKey: 'passportIssueDate' | 'sbookIssueDate' | 'cyprusIssueDate' | 'visaIssueDate',
  expiryKey: 'passportExpiryDate' | 'sbookExpiryDate' | 'cyprusExpiryDate' | 'visaExpiryDate',
): void {
  if (!legacy?.trim() || member[issueKey] || member[expiryKey]) return;
  const { issue, expiry } = parseValidityRange(legacy);
  member[issueKey] = issue;
  member[expiryKey] = expiry;
}

export function mergeUniqueList(existing: string[], ...items: (string | undefined)[]): string[] {
  const set = new Set(existing.filter(Boolean));
  for (const item of items) {
    const v = item?.trim();
    if (v) set.add(v);
  }
  // Preserve order: existing items first (in their original order), then new items
  const result: string[] = [];
  for (const item of existing) {
    if (item && set.has(item)) {
      result.push(item);
      set.delete(item);
    }
  }
  // Add remaining new items at the end
  for (const item of set) {
    result.push(item);
  }
  return result;
}
