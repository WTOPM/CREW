// Pure normalization & migration logic for AppData.
//
// Extracted from StorageService to keep that service focused on state + persistence.
// Everything here is a pure function: it takes raw (possibly legacy / partial) data
// and returns normalized data. No signals, no I/O, no `this`.
//
// Schema is ADDITIVE (see CLAUDE.md): every field is read as `raw.X ?? default`, new
// fields get empty defaults in old data, old data is preserved. Do not add destructive
// migrations here.

import {
  AppData,
  createDefaultDocumentOverlayPrefs,
  createEmptyShipAssetsMeta,
  DocumentStampOptions,
  CrewEffectStampOptions,
  CrewMember,
  Port,
  PortCallHistoryEntry,
  createDefaultCrewArrSettings,
  normalizeHomeListViewSettings,
  createDefaultOutputSettings,
  createDefaultOutputFolderPrefs,
  OUTPUT_FOLDER_SECTIONS,
  type OutputFolderPrefs,
  CustomDocument,
  PortPackage,
  PortAuthority,
  PortPackageItem,
  createDefaultPortOfCallSettings,
  createEmptyPortCallEntry,
  createEmptyShip,
  mergePorts,
  mergeUniqueList,
  normalizeCrewDocuments,
  migrateCrewListFlags,
  migrateCrewMember,
  migratePortsRaw,
  resolvePortRef,
  normalizePortSecLvl,
  normalizePortSettingsDocId,
  normalizePortTerminals,
  normalizeShipStoresDocId,
  type ShipInfo,
} from '../models/crew.models';
import {
  PassengerMember,
  createDefaultPaxArrSettings,
  normalizePaxListType,
  migratePassengerMember,
} from '../models/passenger.models';
import { APP_DATA_SCHEMA_VERSION } from '../data/empty-app-data';
import { POC_DEFAULT_ROW_COUNT, POC_MAX_ROW_COUNT, POC_MIN_ROW_COUNT } from './port-of-call-coordinates';
import { PORT_OF_CALL_HTML_MAX_ROWS_PER_PAGE } from '../models/port-of-call-form-01.paths';
import {
  normalizeCrewEffectForm,
  normalizeCrewEffectForm02,
  normalizeCrewEffectForm03,
} from '../models/crew-effect.models';
import { normalizeNilListForm } from '../models/nil-list.models';
import { normalizeShipMoneyForm } from '../models/ship-money.models';
import {
  normalizeShipStoresForm,
  normalizeShipStoresForm02,
  normalizeShipStoresForm03,
} from '../models/ship-stores.models';
import { normalizeCashAdvanceForm } from '../models/cash-advance.models';
import { normalizeCrewMoneyListForm } from '../models/crew-money-list.models';
import { normalizeNarcoticListForm } from '../models/narcotic-list.models';
import { normalizeDgLibrary } from '../models/dg-manifest.models';
import {
  createDefaultDgUnReference,
  type DgUnReferenceLibrary,
} from '../models/dg-un-reference.models';
import {
  createDefaultDgEmsReference,
  type DgEmsReferenceLibrary,
} from '../models/dg-ems-reference.models';
import type { MfagScheduleRef } from '../data/dg-mfag-reference';
import { normalizeUnNumber, type UnNumberReferenceRow } from '../utils/dg-un-number.util';
import { unNumberReferenceVariantKey } from '../utils/dg-un-reference-variant.util';
import { normalizeReeferLibrary } from '../models/reefer.models';
import { normalizeEtaLibrary, type EtaImportedRoute, type EtaPlan } from '../models/eta.models';
import type { AppSnapshotEtaState } from '../models/app-snapshot.models';
import { normalizePplanLibrary } from '../models/pplan.models';
import { seedPplanSignatureLayoutsFromDraft } from '../utils/pplan-signature-layout.util';
import { normalizeShipFoCurve, normalizeShipSpeedTable } from '../models/ship-speeds.models';
import { normalizeFuelLibrary } from '../models/fuel.models';
import { normalizeAdWorkspace } from '../models/a-and-d.models';
import { normalizePhoneLibrary } from '../models/phone.models';
import { normalizeDepRepLibrary } from '../models/dep-rep.models';
import type { AppSnapshotEntry } from '../models/app-snapshot.models';
import type { DgPageSnapshot } from '../models/dg-page-archive.models';
import type { ReeferPageSnapshot } from '../models/reefer-page-archive.models';
import { extractMainAppSnapshot } from '../utils/app-snapshot.util';
import { coerceIsoDate } from '../utils/date.util';
import {
  isCrewListForm05CssBox,
  normalizeCrewListDocumentPrefs,
  normalizeTableRowCount,
  type CrewEffectHtmlFormStampOptions,
  type PaxHtmlFormStampOptions,
  type PortOfCallHtmlFormStampOptions,
  type ShipStoresHtmlFormStampOptions,
  type NilListHtmlFormStampOptions,
} from '../models/document-overlay.models';
import { isValidStampBox } from '../utils/overlay-stamp-box.util';
import { normalizeCrewSignatureByRow } from '../utils/crew-effect-signature.util';
import { emptyOutputFolderBySection } from '../utils/output-folder-section.util';
import {
  normalizeCrewSignatureCellByRow,
  readCrewEffectHtmlOverlayBox,
} from '../utils/crew-effect-html-overlay.util';

/** Normalize raw (possibly legacy / partial) persisted data into a complete AppData. */
export function normalizeAppData(raw: Partial<AppData> & { ports?: unknown }): AppData {
  const ship = { ...createEmptyShip(), ...raw.ship };
  const shipSpeeds = normalizeShipSpeedTable(raw.shipSpeeds);
  const shipFoCurve = normalizeShipFoCurve(raw.shipFoCurve);
  migrateLegacyShipDraftFields(ship, raw.ship);
  ship.dateOfArrival = coerceIsoDate(ship.dateOfArrival);
  ship.dateOfDeparture = coerceIsoDate(ship.dateOfDeparture);
  let crew = (raw.crew ?? []).map((m) => normalizeMember(m, raw.ports));
  const crewArr = { ...createDefaultCrewArrSettings(), ...raw.crewArr };
  const homeListView = normalizeHomeListViewSettings(raw.homeListView);
  // Ports/ranks/nationalities are user-managed suggestion lists: keep exactly what
  // was saved (so Settings deletions are permanent) and only derive from referenced
  // data / defaults on first run, when the field is absent.
  const portsProvided = Array.isArray(raw.ports);
  // When ports were saved, keep EXACTLY them (dedupe only). Do NOT route through
  // mergePorts on the saved list — only derive missing ports from ship/crew refs.
  let ports = portsProvided
    ? dedupePorts(raw.ports as unknown[])
    : mergePorts(
        [],
        ship.portOfCall,
        ship.lastPortOfCall,
        ship.nextPortOfCall,
        ship.homeport,
        ship.waterTestPort,
        ship.sanitationCertificateIssuedAt,
        ...crew.map((c) => c.joiningPort),
      );
  ship.homeport = resolvePortRef(ship.homeport, ports)?.name ?? ship.homeport;
  ship.waterTestPort = resolvePortRef(ship.waterTestPort, ports)?.name ?? ship.waterTestPort;
  ship.sanitationCertificateIssuedAt =
    resolvePortRef(ship.sanitationCertificateIssuedAt, ports)?.name ??
    ship.sanitationCertificateIssuedAt;
  ship.portOfCall = resolvePortRef(ship.portOfCall, ports)?.name ?? ship.portOfCall;
  ship.lastPortOfCall = resolvePortRef(ship.lastPortOfCall, ports)?.name ?? ship.lastPortOfCall;
  ship.nextPortOfCall = resolvePortRef(ship.nextPortOfCall, ports)?.name ?? ship.nextPortOfCall;
  crew = crew.map((m) => ({
    ...m,
    joiningPort: resolvePortRef(m.joiningPort, ports)?.name ?? m.joiningPort,
  }));
  crew = rescueOrphanCrew(crew);
  let passengers = (raw.passengers ?? []).map((m) => normalizePassenger(m, raw.ports));
  passengers = rescueOrphanPassengers(passengers);
  const paxArr = {
    ...createDefaultPaxArrSettings(),
    ...raw.paxArr,
    listType: normalizePaxListType(raw.paxArr?.listType),
  };
  const ranks = Array.isArray(raw.ranks)
    ? mergeUniqueList(raw.ranks)
    : mergeUniqueList([], ...crew.map((c) => c.rank));
  const nationalities = Array.isArray(raw.nationalities)
    ? mergeUniqueList(raw.nationalities)
    : mergeUniqueList(
        [],
        ship.nationality,
        ...crew.map((c) => c.nationality),
        ...passengers.map((p) => p.nationality),
      );
  const portCallHistory = normalizePortCallHistory(raw, ports);
  if (!portsProvided) {
    ports = mergePorts(ports, ...portCallHistory.map((e) => e.portName));
  }
  const portOfCall = normalizePortOfCallSettings(raw.portOfCall);
  const shipStoresForm = normalizeShipStoresForm(raw.shipStoresForm);
  const { shipStoresForm02, shipStoresForm03 } = normalizeShipStoresForms(raw);
  const crewEffectForm = normalizeCrewEffectForm(raw.crewEffectForm);
  const { crewEffectForm02, crewEffectForm03 } = normalizeCrewEffectForms(raw);
  const nilListForm = normalizeNilListForm(raw.nilListForm);
  const shipMoneyForm = normalizeShipMoneyForm(raw.shipMoneyForm);
  const cashAdvanceForm = normalizeCashAdvanceForm(raw.cashAdvanceForm);
  const crewMoneyListForm = normalizeCrewMoneyListForm(raw.crewMoneyListForm);
  const narcoticListForm = normalizeNarcoticListForm(raw.narcoticListForm);
  const dgLibrary = normalizeDgLibrary(
    raw.dgLibrary,
    (
      raw as Partial<
        AppData & { dgManifestForm?: import('../models/dg-manifest.models').DgManifestFormSettings }
      >
    ).dgManifestForm,
    ports,
    ship,
  );
  const dgUnReference = normalizeDgUnReference(raw.dgUnReference);
  const dgEmsReference = normalizeDgEmsReference(raw.dgEmsReference);
  const reeferLibrary = normalizeReeferLibrary(raw.reeferLibrary, ports, ship);
  const etaLibrary = normalizeEtaLibrary(raw.etaLibrary);
  const pplanRaw = raw.pplanLibrary;
  const pplanNormalized = normalizePplanLibrary(pplanRaw);
  const pplanHasPersonLayouts =
    !!pplanRaw &&
    typeof pplanRaw === 'object' &&
    'signatureLayoutsByCrewId' in (pplanRaw as object);
  const pplanLibrary = pplanHasPersonLayouts
    ? pplanNormalized
    : seedPplanSignatureLayoutsFromDraft(pplanNormalized, {
        ...raw,
        crew,
        ship,
      } as AppData);
  const fuelLibrary = normalizeFuelLibrary(raw.fuelLibrary);
  const adWorkspace = normalizeAdWorkspace(raw.adWorkspace);
  const phoneLibrary = normalizePhoneLibrary(raw.phoneLibrary);
  const depRepLibrary = normalizeDepRepLibrary(raw.depRepLibrary);
  const appSnapshots = normalizeAppSnapshotEntries(raw.appSnapshots);
  const dgPageArchives = normalizeDgPageArchiveEntries(raw.dgPageArchives, ports);
  const reeferPageArchives = normalizeReeferPageArchiveEntries(raw.reeferPageArchives, ports);
  const documentOverlay = normalizeDocumentOverlay(raw.documentOverlay, raw);
  const shipAssets = { ...createEmptyShipAssetsMeta(), ...raw.shipAssets };
  const outputSettings = normalizeOutputSettings(raw.outputSettings);
  const printPackages = normalizePrintPackages(
    migrateLegacyPrintPackageDocIds(raw.printPackages, raw.seedVersion),
  );
  const customDocuments = normalizeCustomDocuments(raw.customDocuments);
  return {
    ship,
    shipSpeeds,
    shipFoCurve,
    crew,
    crewArrivalOrder: normalizeListOrder(raw.crewArrivalOrder),
    crewDepartureOrder: normalizeListOrder(raw.crewDepartureOrder),
    crewArr,
    homeListView,
    passengers,
    passengerArrivalOrder: normalizeListOrder(raw.passengerArrivalOrder),
    passengerDepartureOrder: normalizeListOrder(raw.passengerDepartureOrder),
    paxArr,
    ports,
    ranks: mergeUniqueList(ranks),
    nationalities: mergeUniqueList(nationalities),
    portCallHistory,
    portOfCall,
    shipStoresSettingsDocId: normalizeShipStoresDocId(raw.shipStoresSettingsDocId),
    shipStoresForm,
    shipStoresForm02,
    shipStoresForm03,
    crewEffectForm,
    crewEffectForm02,
    crewEffectForm03,
    nilListForm,
    shipMoneyForm,
    cashAdvanceForm,
    crewMoneyListForm,
    narcoticListForm,
    dgLibrary,
    dgUnReference,
    dgEmsReference,
    reeferLibrary,
    etaLibrary,
    pplanLibrary,
    fuelLibrary,
    adWorkspace,
    phoneLibrary,
    depRepLibrary,
    appSnapshots,
    dgPageArchives,
    reeferPageArchives,
    documentOverlay,
    shipAssets,
    outputSettings,
    printPackages,
    customDocuments,
    seedVersion: APP_DATA_SCHEMA_VERSION,
  };
}

function sortNewestFirstBySavedAt<T extends { savedAt: string }>(list: T[]): T[] {
  return [...list].sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

/** Normalize Home Save/Load entries stored in AppData (shared across PCs). */
export function normalizeAppSnapshotEntries(raw: unknown): AppSnapshotEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: AppSnapshotEntry[] = [];
  for (const item of raw) {
    const entry = coerceAppSnapshotEntry(item);
    if (entry) out.push(entry);
  }
  return sortNewestFirstBySavedAt(out);
}

function coerceAppSnapshotEntry(raw: unknown): AppSnapshotEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const id = String(o['id'] ?? '').trim();
  const label = String(o['label'] ?? '').trim();
  const savedAt = String(o['savedAt'] ?? '').trim();
  const dataRaw = o['data'];
  if (!id || !label || !dataRaw || typeof dataRaw !== 'object') return null;
  const empty = {
    dgLibrary: undefined,
    dgUnReference: undefined,
    dgEmsReference: undefined,
    reeferLibrary: undefined,
    appSnapshots: [] as AppSnapshotEntry[],
    dgPageArchives: [] as DgPageSnapshot[],
    reeferPageArchives: [] as ReeferPageSnapshot[],
  };
  try {
    const data = extractMainAppSnapshot(
      normalizeAppData({
        ...(dataRaw as Partial<AppData>),
        ...empty,
      }),
    );
    return {
      id,
      label,
      savedAt: savedAt || new Date().toISOString(),
      portName: String(o['portName'] ?? data.ship.portOfCall ?? '').trim(),
      voyageNumber: String(o['voyageNumber'] ?? data.ship.voyageNumber ?? '').trim(),
      arrivalDate: String(o['arrivalDate'] ?? data.ship.dateOfArrival ?? '').trim(),
      data,
      eta: coerceAppSnapshotEta(o['eta']),
    };
  } catch {
    return null;
  }
}

function coerceAppSnapshotEta(raw: unknown): AppSnapshotEtaState | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as { draft?: unknown; importedRoute?: unknown };
  if (!o.draft || typeof o.draft !== 'object') return null;
  const lib = normalizeEtaLibrary({
    draft: o.draft as EtaPlan,
    importedRoute: (o.importedRoute ?? null) as EtaImportedRoute | null,
  });
  return {
    draft: lib.draft,
    importedRoute: lib.importedRoute,
  };
}

export function normalizeDgPageArchiveEntries(
  raw: unknown,
  ports: Port[] = [],
): DgPageSnapshot[] {
  if (!Array.isArray(raw)) return [];
  const out: DgPageSnapshot[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const id = String(o['id'] ?? '').trim();
    const label = String(o['label'] ?? '').trim();
    const savedAt = String(o['savedAt'] ?? '').trim();
    const shipRaw = o['ship'];
    const libRaw = o['dgLibrary'];
    if (!id || !label || !shipRaw || typeof shipRaw !== 'object' || !libRaw) continue;
    const shipObj = shipRaw as Record<string, unknown>;
    out.push({
      id,
      label,
      savedAt: savedAt || new Date().toISOString(),
      ship: {
        voyageNumber: String(shipObj['voyageNumber'] ?? '').trim(),
        portOfCall: String(shipObj['portOfCall'] ?? '').trim(),
        nextPortOfCall: String(shipObj['nextPortOfCall'] ?? '').trim(),
        dateOfDeparture: String(shipObj['dateOfDeparture'] ?? '').trim(),
        dateOfArrival: String(shipObj['dateOfArrival'] ?? '').trim(),
      },
      dgLibrary: normalizeDgLibrary(libRaw as never, undefined, ports),
    });
  }
  return sortNewestFirstBySavedAt(out);
}

export function normalizeReeferPageArchiveEntries(
  raw: unknown,
  ports: Port[] = [],
): ReeferPageSnapshot[] {
  if (!Array.isArray(raw)) return [];
  const out: ReeferPageSnapshot[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const id = String(o['id'] ?? '').trim();
    const label = String(o['label'] ?? '').trim();
    const savedAt = String(o['savedAt'] ?? '').trim();
    const shipRaw = o['ship'];
    const libRaw = o['reeferLibrary'];
    if (!id || !label || !shipRaw || typeof shipRaw !== 'object' || !libRaw) continue;
    const shipObj = shipRaw as Record<string, unknown>;
    out.push({
      id,
      label,
      savedAt: savedAt || new Date().toISOString(),
      ship: {
        voyageNumber: String(shipObj['voyageNumber'] ?? '').trim(),
        portOfCall: String(shipObj['portOfCall'] ?? '').trim(),
        dateOfDeparture: String(shipObj['dateOfDeparture'] ?? '').trim(),
      },
      reeferLibrary: normalizeReeferLibrary(libRaw as never, ports),
    });
  }
  return sortNewestFirstBySavedAt(out);
}

function normalizeListOrder(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const ids = raw.map((id) => String(id).trim()).filter(Boolean);
  return ids.length ? ids : undefined;
}

function normalizeCustomDocuments(raw: unknown): CustomDocument[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((d) => ({
      id: String((d as CustomDocument)?.id ?? '').trim() || crypto.randomUUID(),
      name: String((d as CustomDocument)?.name ?? '').trim(),
      dataBase64: String((d as CustomDocument)?.dataBase64 ?? ''),
    }))
    .filter((d) => d.name && d.dataBase64);
}

/**
 * Normalize the saved IMDG UN reference. Anything unreadable falls back to the
 * bundled baseline; an imported list is kept as saved (deduped by UN+PG+PSN)
 * so a user who wiped entries on purpose does not get the baseline injected again.
 */
function normalizeDgUnReference(raw: unknown): DgUnReferenceLibrary {
  const base = createDefaultDgUnReference();
  if (!raw || typeof raw !== 'object') return base;

  const source = raw as Partial<DgUnReferenceLibrary>;
  if (source.origin !== 'custom' || !Array.isArray(source.entries)) return base;

  const byKey = new Map<string, UnNumberReferenceRow>();
  for (const item of source.entries) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Partial<UnNumberReferenceRow>;
    const unNo = normalizeUnNumber(row.unNo);
    if (!/^\d{4}$/.test(unNo) || unNo === '0000') continue;
    const next: UnNumberReferenceRow = {
      unNo,
      description: String(row.description ?? '').trim(),
      dgClass: String(row.dgClass ?? '').trim(),
      packingGroup: String(row.packingGroup ?? '').trim(),
      subRisk: String(row.subRisk ?? '').trim(),
      fire: String(row.fire ?? '').trim(),
      spillage: String(row.spillage ?? '').trim(),
      marinePollutant: row.marinePollutant === true,
    };
    if (!next.description) continue;
    byKey.set(unNumberReferenceVariantKey(next), next);
  }

  return {
    origin: 'custom',
    entries: [...byKey.values()].sort((a, b) =>
      a.unNo.localeCompare(b.unNo, undefined, { numeric: true }),
    ),
    fileName: String(source.fileName ?? '').trim(),
    amendment: String(source.amendment ?? '').trim(),
    updatedAt: String(source.updatedAt ?? '').trim(),
  };
}

function normalizeEmsScheduleRows(raw: unknown): MfagScheduleRef[] {
  if (!Array.isArray(raw)) return [];
  const byCode = new Map<string, MfagScheduleRef>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Partial<MfagScheduleRef>;
    const code = String(row.code ?? '')
      .trim()
      .toUpperCase()
      .replace(/[\u2013\u2014]/g, '-');
    const pageRef = String(row.pageRef ?? '').trim();
    if (!/^[FS]-[A-Z]$/.test(code) || !pageRef) continue;
    byCode.set(code, { code, pageRef });
  }
  return [...byCode.values()].sort((a, b) => a.code.localeCompare(b.code));
}

function normalizeDgEmsReference(raw: unknown): DgEmsReferenceLibrary {
  const base = createDefaultDgEmsReference();
  if (!raw || typeof raw !== 'object') return base;
  const source = raw as Partial<DgEmsReferenceLibrary>;
  if (source.origin !== 'custom') return base;
  const fire = normalizeEmsScheduleRows(source.fire);
  const spillage = normalizeEmsScheduleRows(source.spillage);
  if (!fire.length && !spillage.length) return base;
  return {
    origin: 'custom',
    fire,
    spillage,
    fireFileName: String(source.fireFileName ?? '').trim(),
    spillageFileName: String(source.spillageFileName ?? '').trim(),
    updatedAt: String(source.updatedAt ?? '').trim(),
  };
}

/** Dedupe a saved ports array WITHOUT injecting DEFAULT_PORTS (keeps user deletions). */
function dedupePorts(raw: unknown[]): Port[] {
  const map = new Map<string, Port>();
  for (const p of raw) {
    if (typeof p === 'string') {
      const name = p.trim();
      if (name) map.set(name.toLowerCase(), { name, code: '', country: '' });
    } else if (p && typeof p === 'object' && 'name' in p) {
      const port = p as Port;
      if (port.name) {
        const timeZone =
          typeof port.timeZone === 'string' && port.timeZone.trim()
            ? port.timeZone.trim()
            : undefined;
        map.set(port.name.toLowerCase(), {
          name: port.name,
          code: port.code || '',
          country: port.country || '',
          ...(timeZone ? { timeZone } : {}),
          terminals: normalizePortTerminals(port.terminals),
        });
      }
    }
  }
  return [...map.values()];
}

function migrateLegacyPrintPackageDocIds(raw: unknown, seedVersion: unknown): unknown {
  if (typeof seedVersion === 'number' && seedVersion >= APP_DATA_SCHEMA_VERSION) {
    return raw;
  }
  if (!Array.isArray(raw)) return raw;
  return raw.map((pkg) => {
    const authorities = (pkg as PortPackage)?.authorities;
    if (!Array.isArray(authorities)) return pkg;
    return {
      ...(pkg as PortPackage),
      authorities: authorities.map((auth) => ({
        ...auth,
        items: auth.items.map((item) => {
          if (item.documentId === 'shipStores02') {
            return { ...item, documentId: 'shipStores03' };
          }
          if (item.documentId === 'crewEffect02') {
            return { ...item, documentId: 'crewEffect03' };
          }
          return item;
        }),
      })),
    };
  });
}

function normalizePrintPackages(raw: unknown): PortPackage[] {
  if (!Array.isArray(raw)) return [];
  const normItems = (items: unknown): PortPackageItem[] =>
    Array.isArray(items)
      ? items.map((it) => ({
          documentId: String((it as PortPackageItem)?.documentId ?? '').trim(),
          copies: Math.max(
            1,
            Math.min(99, Math.round(Number((it as PortPackageItem)?.copies) || 1)),
          ),
        }))
      : [];

  const byPort = new Map<string, PortAuthority[]>();
  for (const pkg of raw) {
    const port = String((pkg as PortPackage)?.port ?? '').trim();
    if (!port) continue;
    let authorities: PortAuthority[];
    if (Array.isArray((pkg as PortPackage).authorities)) {
      authorities = (pkg as PortPackage).authorities.map((a) => ({
        name: String((a as PortAuthority)?.name ?? '').trim(),
        items: normItems((a as PortAuthority)?.items),
        includeInPrint: (a as PortAuthority)?.includeInPrint !== false,
      }));
    } else if (Array.isArray((pkg as { items?: unknown }).items)) {
      // Legacy: flat items -> single "General" authority.
      authorities = [
        {
          name: 'General',
          items: normItems((pkg as { items?: unknown }).items),
          includeInPrint: true,
        },
      ];
    } else {
      authorities = [];
    }
    byPort.set(port, authorities);
  }
  return [...byPort.entries()].map(([port, authorities]) => ({ port, authorities }));
}

export function normalizeOutputSettings(
  raw: Partial<AppData['outputSettings']> | undefined,
): AppData['outputSettings'] {
  const defaults = createDefaultOutputSettings();
  const legacyPaths = normalizeSavedPaths(raw?.savedPaths);
  const legacyActive = (raw?.activePath ?? defaults.activePath).trim();
  const legacyOn = raw?.saveToFolder === true;

  const rawBy = (raw as { bySection?: Partial<Record<string, Partial<OutputFolderPrefs>>> } | undefined)
    ?.bySection;
  const bySection = emptyOutputFolderBySection();
  for (const section of OUTPUT_FOLDER_SECTIONS) {
    const bucket = rawBy?.[section];
    bySection[section] = normalizeOutputFolderPrefs(bucket);
  }

  // Migrate flat legacy fields into Home when that bucket is still empty.
  const homeEmpty =
    !bySection.home.activePath && bySection.home.savedPaths.length === 0 && !bySection.home.saveToFolder;
  if (homeEmpty && (legacyActive || legacyPaths.length > 0 || legacyOn)) {
    bySection.home = normalizeOutputFolderPrefs({
      saveToFolder: legacyOn,
      activePath: legacyActive,
      savedPaths: legacyPaths,
    });
  }

  // Keep top-level mirrors of Home for older readers / section-merge tests.
  return {
    saveToFolder: bySection.home.saveToFolder,
    activePath: bySection.home.activePath,
    savedPaths: bySection.home.savedPaths,
    printerName: (raw?.printerName ?? defaults.printerName).trim(),
    bySection,
  };
}

function normalizeSavedPaths(raw: unknown): string[] {
  return Array.from(
    new Set(
      (Array.isArray(raw) ? raw : [])
        .map((p) => String(p).trim())
        .filter((p) => p.length > 0),
    ),
  ).slice(0, 5);
}

function normalizeOutputFolderPrefs(
  raw: Partial<OutputFolderPrefs> | undefined,
): OutputFolderPrefs {
  const defaults = createDefaultOutputFolderPrefs();
  const savedPaths = normalizeSavedPaths(raw?.savedPaths);
  let activePath = (raw?.activePath ?? defaults.activePath).trim();
  if (activePath && !savedPaths.includes(activePath)) {
    // Keep active even if not in the list yet (normalize will not drop it from UI).
  }
  return {
    saveToFolder: raw?.saveToFolder === true,
    activePath,
    savedPaths,
  };
}

function normalizeDocumentOverlay(
  raw: Partial<AppData['documentOverlay']> | undefined,
  appRaw?: Partial<AppData>,
): AppData['documentOverlay'] {
  const defaults = createDefaultDocumentOverlayPrefs();
  const seedVersion = typeof appRaw?.seedVersion === 'number' ? appRaw.seedVersion : 0;
  const migrateShipStoresOverlay =
    seedVersion < APP_DATA_SCHEMA_VERSION && raw?.shipStores03 == null && raw?.shipStores02 != null;
  const migrateCrewEffectOverlay =
    seedVersion < APP_DATA_SCHEMA_VERSION && raw?.crewEffect03 == null && raw?.crewEffect02 != null;

  const shipStores02Raw = migrateShipStoresOverlay ? undefined : raw?.shipStores02;
  const shipStores03Raw = migrateShipStoresOverlay ? raw?.shipStores02 : raw?.shipStores03;
  const crewEffect02Raw = migrateCrewEffectOverlay ? undefined : raw?.crewEffect02;
  const crewEffect03Raw = migrateCrewEffectOverlay ? raw?.crewEffect02 : raw?.crewEffect03;

  const out: AppData['documentOverlay'] = {
    crewList: normalizeCrewListDocumentPrefs(raw?.crewList),
    pax: normalizePaxHtmlFormPrefs(raw?.pax, defaults.pax),
    paxV2: normalizePaxHtmlFormPrefs(raw?.paxV2, defaults.paxV2),
    portOfCall: normalizePortOfCallHtmlFormPrefs(raw?.portOfCall, defaults.portOfCall),
    portsOfCall: normalizePortOfCallHtmlFormPrefs(raw?.portsOfCall, defaults.portsOfCall),
    mdh: normalizeStampDocumentPrefs(raw?.mdh, defaults.mdh),
    crewVaccine: normalizeStampDocumentPrefs(raw?.crewVaccine, defaults.crewVaccine),
    airdraft: normalizeStampDocumentPrefs(raw?.airdraft, defaults.airdraft),
    shipStores: normalizeShipStoresHtmlFormPrefs(raw?.shipStores, defaults.shipStores),
    shipStores02: normalizeShipStoresHtmlFormPrefs(shipStores02Raw, defaults.shipStores02),
    shipStores03: normalizeStampDocumentPrefs(
      shipStores03Raw as Partial<DocumentStampOptions> | undefined,
      defaults.shipStores03,
    ),
    crewEffect: normalizeCrewEffectHtmlFormPrefs(raw?.crewEffect, defaults.crewEffect),
    crewEffect02: normalizeCrewEffectHtmlFormPrefs(crewEffect02Raw, defaults.crewEffect02),
    crewEffect03: normalizeCrewEffectStampPrefs(
      crewEffect03Raw as Partial<CrewEffectStampOptions> | undefined,
      defaults.crewEffect03,
    ),
    nilList: normalizeNilListHtmlFormPrefs(raw?.nilList, defaults.nilList),
    shipMoney: normalizeStampDocumentPrefs(raw?.shipMoney, defaults.shipMoney),
    cashAdvance: normalizeStampDocumentPrefs(raw?.cashAdvance, defaults.cashAdvance),
    crewMoney: normalizeStampDocumentPrefs(raw?.crewMoney, defaults.crewMoney),
    narcoticList: normalizeStampDocumentPrefs(raw?.narcoticList, defaults.narcoticList),
    sso0108PortCalls: normalizeStampDocumentPrefs(raw?.sso0108PortCalls, defaults.sso0108PortCalls),
  };
  return out;
}

function normalizeStampDocumentPrefs<T extends DocumentStampOptions>(
  raw: Partial<T> | undefined,
  defaults: T,
  extra?: Omit<T, keyof DocumentStampOptions>,
): T {
  const base: DocumentStampOptions = {
    useStamp: raw?.useStamp ?? defaults.useStamp,
    useSignature: raw?.useSignature ?? defaults.useSignature,
    useStampAttachment: raw?.useStampAttachment ?? defaults.useStampAttachment ?? false,
    useSignatureAttachment: raw?.useSignatureAttachment ?? defaults.useSignatureAttachment ?? false,
    ...(typeof raw?.overlayRotation === 'number' ? { overlayRotation: raw.overlayRotation } : {}),
    ...(typeof raw?.overlayRotationAttachment === 'number'
      ? { overlayRotationAttachment: raw.overlayRotationAttachment }
      : {}),
    ...(isValidStampBox(raw?.stampBox) ? { stampBox: { ...raw!.stampBox! } } : {}),
    ...(isValidStampBox(raw?.stampBoxAttachment)
      ? { stampBoxAttachment: { ...raw!.stampBoxAttachment! } }
      : {}),
    ...(isValidStampBox(raw?.signatureBox) ? { signatureBox: { ...raw!.signatureBox! } } : {}),
    ...(isValidStampBox(raw?.signatureBoxAttachment)
      ? { signatureBoxAttachment: { ...raw!.signatureBoxAttachment! } }
      : {}),
  };
  return { ...defaults, ...extra, ...base } as T;
}

function preserveHtmlFormCssOverlayBoxes<
  T extends { stampBox?: unknown; signatureBox?: unknown },
>(raw: Partial<{ stampBox?: unknown; signatureBox?: unknown }> | undefined, out: T): void {
  if (isCrewListForm05CssBox(raw?.stampBox)) {
    out.stampBox = raw.stampBox;
  }
  if (isCrewListForm05CssBox(raw?.signatureBox)) {
    out.signatureBox = raw.signatureBox;
  }
}

function normalizeShipStoresHtmlFormPrefs(
  raw: Partial<ShipStoresHtmlFormStampOptions> | undefined,
  defaults: ShipStoresHtmlFormStampOptions,
): ShipStoresHtmlFormStampOptions {
  const base = normalizeStampDocumentPrefs(
    raw as Partial<DocumentStampOptions>,
    defaults as DocumentStampOptions,
  );
  const out: ShipStoresHtmlFormStampOptions = { ...base };
  preserveHtmlFormCssOverlayBoxes(raw, out);
  if (raw?.cellStyles && typeof raw.cellStyles === 'object') {
    out.cellStyles = raw.cellStyles;
  }
  if (raw?.cellValues && typeof raw.cellValues === 'object') {
    out.cellValues = stripShipStoresLiveCellValues(raw.cellValues);
  }
  return out;
}

/** Drop frozen ship/article cell text — always come from ship + shipStoresForm*. */
function stripShipStoresLiveCellValues(
  cellValues: Record<string, unknown>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, val] of Object.entries(cellValues)) {
    if (/^d-\d+-[012]$/i.test(key)) continue;
    if (
      key === 'h-nameOfShip' ||
      key === 'h-port' ||
      key === 'h-date' ||
      key === 'h-nationality' ||
      key === 'h-portsRoute' ||
      key === 'h-persons' ||
      key === 'h-period' ||
      key === 'h-storage' ||
      key === 'h-imo' ||
      key === 'h-callSign' ||
      key === 'footer-date' ||
      key === 'footer-master'
    ) {
      continue;
    }
    if (typeof val === 'string') out[key] = val;
  }
  return out;
}

function normalizeNilListHtmlFormPrefs(
  raw: Partial<NilListHtmlFormStampOptions> | undefined,
  defaults: NilListHtmlFormStampOptions,
): NilListHtmlFormStampOptions {
  const base = normalizeStampDocumentPrefs(
    raw as Partial<DocumentStampOptions>,
    defaults as DocumentStampOptions,
  );
  const out: NilListHtmlFormStampOptions = { ...base };
  preserveHtmlFormCssOverlayBoxes(raw, out);
  return out;
}

function normalizePortOfCallHtmlFormPrefs(
  raw: Partial<PortOfCallHtmlFormStampOptions> | undefined,
  defaults: PortOfCallHtmlFormStampOptions,
): PortOfCallHtmlFormStampOptions {
  const base = normalizeStampDocumentPrefs(raw, defaults);
  const out: PortOfCallHtmlFormStampOptions = { ...base };
  preserveHtmlFormCssOverlayBoxes(raw, out);
  if (raw?.cellStyles && typeof raw.cellStyles === 'object') {
    out.cellStyles = raw.cellStyles;
  }
  if (raw?.cellValues && typeof raw.cellValues === 'object') {
    out.cellValues = stripPortOfCallHistoryCellValues(raw.cellValues);
  }
  const rows = raw?.rowsPerPage ?? defaults.rowsPerPage ?? POC_DEFAULT_ROW_COUNT;
  out.rowsPerPage = Math.min(PORT_OF_CALL_HTML_MAX_ROWS_PER_PAGE, Math.max(POC_MIN_ROW_COUNT, rows));
  if (typeof raw?.footerSignatureDate === 'string') {
    out.footerSignatureDate = raw.footerSignatureDate;
  }
  // footerMasterName is live from crew — never persist a frozen captain.
  if (
    raw?.dateDisplayFormat === 'dot' ||
    raw?.dateDisplayFormat === 'shortMonth' ||
    raw?.dateDisplayFormat === 'fullMonth' ||
    raw?.dateDisplayFormat === 'isoSlash'
  ) {
    out.dateDisplayFormat = raw.dateDisplayFormat;
  }
  return out;
}

/** Drop frozen history/LOCODE cell text — ports always come from portCallHistory. */
function stripPortOfCallHistoryCellValues(
  cellValues: Record<string, unknown>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, val] of Object.entries(cellValues)) {
    if (/^d-\d+-\d+[a-z]*$/i.test(key)) continue;
    if (
      key === 'h-0-0' ||
      key === 'h-0-1' ||
      key === 'h-0-2' ||
      key === 'h-0-3' ||
      key === 'h-1-0' ||
      key === 'h-1-1' ||
      key === 'h-1-2' ||
      key === 'h-1-3'
    ) {
      continue;
    }
    if (typeof val === 'string') out[key] = val;
  }
  return out;
}

function normalizePaxHtmlFormPrefs(
  raw: Partial<PaxHtmlFormStampOptions> | undefined,
  defaults: PaxHtmlFormStampOptions,
): PaxHtmlFormStampOptions {
  const base = normalizeStampDocumentPrefs(raw, defaults);
  const out: PaxHtmlFormStampOptions = { ...base };
  if (raw?.cellStyles && typeof raw.cellStyles === 'object') {
    out.cellStyles = raw.cellStyles;
  }
  if (raw?.cellValues && typeof raw.cellValues === 'object') {
    out.cellValues = raw.cellValues;
  }
  if (typeof raw?.footerSignatureDate === 'string') {
    out.footerSignatureDate = raw.footerSignatureDate;
  }
  // footerMasterName is live from crew — never persist a frozen captain.
  if (isCrewListForm05CssBox(raw?.stampBox)) {
    out.stampBox = raw.stampBox;
  }
  if (isCrewListForm05CssBox(raw?.signatureBox)) {
    out.signatureBox = raw.signatureBox;
  }
  const tableRowCount = normalizeTableRowCount(raw?.tableRowCount);
  if (tableRowCount != null) {
    out.tableRowCount = tableRowCount;
  }
  return out;
}

function normalizeCrewEffectHtmlFormPrefs(
  raw: Partial<CrewEffectHtmlFormStampOptions> | undefined,
  defaults: CrewEffectHtmlFormStampOptions,
): CrewEffectHtmlFormStampOptions {
  const stampCss = readCrewEffectHtmlOverlayBox(raw?.stampBox);
  const signatureCss = readCrewEffectHtmlOverlayBox(raw?.signatureBox, {
    stampIsCss: !!stampCss,
    isMasterSignature: true,
  });
  const out: CrewEffectHtmlFormStampOptions = {
    useStamp: raw?.useStamp ?? defaults.useStamp ?? false,
    useSignature: raw?.useSignature ?? defaults.useSignature ?? false,
    useCrewSignatures: raw?.useCrewSignatures ?? defaults.useCrewSignatures ?? false,
    crewSignatureByRow: normalizeCrewSignatureCellByRow(
      raw?.crewSignatureByRow as Record<string, unknown> | undefined,
    ),
  };
  if (stampCss) out.stampBox = stampCss;
  if (signatureCss) out.signatureBox = signatureCss;
  if (raw?.cellStyles && typeof raw.cellStyles === 'object') {
    out.cellStyles = raw.cellStyles;
  }
  if (raw?.cellValues && typeof raw.cellValues === 'object') {
    out.cellValues = stripCrewEffectLiveCellValues(raw.cellValues);
  }
  return out;
}

/**
 * Drop frozen voyage / identity cells from Crew Effect overlays.
 * Ship, port, dates, master, and crew name/rank always come from live app data.
 * Keep `_ceMode` — Arrival/Departure is a document setting (like Ship Stores `_ssMode`).
 */
function stripCrewEffectLiveCellValues(
  cellValues: Record<string, unknown>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, val] of Object.entries(cellValues)) {
    // Form 01/02 identity cols: no / name / rank (and form 01 equivalent leading cols).
    if (/^d-\d+-[012]$/i.test(key)) continue;
    if (
      key === 'h-nameOfShip' ||
      key === 'h-port' ||
      key === 'h-date' ||
      key === 'h-nationality' ||
      key === 'footer-date' ||
      key === 'footer-master'
    ) {
      continue;
    }
    if (typeof val === 'string') out[key] = val;
  }
  return out;
}

function normalizeCrewEffectStampPrefs(
  raw: Partial<CrewEffectStampOptions> | undefined,
  defaults: CrewEffectStampOptions,
): CrewEffectStampOptions {
  const base = normalizeStampDocumentPrefs(raw, defaults);
  const out: CrewEffectStampOptions = {
    ...base,
    useCrewSignatures: raw?.useCrewSignatures ?? defaults.useCrewSignatures ?? false,
    ...(isValidStampBox(raw?.crewSignatureBase)
      ? { crewSignatureBase: { ...raw!.crewSignatureBase! } }
      : defaults.crewSignatureBase
        ? { crewSignatureBase: { ...defaults.crewSignatureBase } }
        : {}),
    crewSignatureByRow: normalizeCrewSignatureByRow(
      raw?.crewSignatureByRow as Record<string, unknown> | undefined,
    ),
  };
  preserveHtmlFormCssOverlayBoxes(raw, out);
  return out;
}

function normalizePortCallHistory(raw: Partial<AppData>, ports: Port[]): PortCallHistoryEntry[] {
  const history = (raw.portCallHistory ?? []).map((entry) => ({
    ...createEmptyPortCallEntry(),
    ...entry,
    id: entry.id || crypto.randomUUID(),
  }));

  return history.map((entry) => ({
    ...entry,
    portName: resolvePortRef(entry.portName, ports)?.name ?? entry.portName,
    secLvl: normalizePortSecLvl(entry.secLvl),
  }));
}

export function normalizePortOfCallSettings(
  raw: Partial<AppData['portOfCall']> | undefined,
): AppData['portOfCall'] {
  const defaults = createDefaultPortOfCallSettings();
  const count = raw?.pdfRowCount ?? defaults.pdfRowCount;
  return {
    pdfRowCount: Math.min(POC_MAX_ROW_COUNT, Math.max(POC_MIN_ROW_COUNT, count)),
    settingsDocId: normalizePortSettingsDocId(raw?.settingsDocId ?? defaults.settingsDocId),
  };
}

function normalizeMember(
  raw: Partial<CrewMember> & { familyNameGivenNames?: string },
  portsRaw?: unknown,
): CrewMember {
  const ports = migratePortsRaw(portsRaw);
  const member = migrateCrewMember(raw);
  if (member.joiningPort) {
    member.joiningPort = resolvePortRef(member.joiningPort, ports)?.name ?? member.joiningPort;
  }
  return normalizeCrewDocuments(migrateCrewListFlags(member));
}

function normalizePassenger(
  raw: Partial<PassengerMember> & { familyNameGivenNames?: string },
  portsRaw?: unknown,
): PassengerMember {
  const ports = migratePortsRaw(portsRaw);
  const member = migratePassengerMember(raw);
  member.voyageStays = member.voyageStays.map((stay) => ({
    ...stay,
    embarkationPort: resolvePortRef(stay.embarkationPort, ports)?.name ?? stay.embarkationPort,
    disembarkationPort:
      resolvePortRef(stay.disembarkationPort, ports)?.name ?? stay.disembarkationPort,
  }));
  return member;
}

function normalizeShipStoresForms(raw: Partial<AppData>): {
  shipStoresForm02: ReturnType<typeof normalizeShipStoresForm02>;
  shipStoresForm03: ReturnType<typeof normalizeShipStoresForm03>;
} {
  const seedVersion = typeof raw.seedVersion === 'number' ? raw.seedVersion : 0;
  const migrateGermanyTo03 = seedVersion < APP_DATA_SCHEMA_VERSION && raw.shipStoresForm03 == null;

  if (migrateGermanyTo03) {
    return {
      shipStoresForm02: normalizeShipStoresForm02(undefined),
      shipStoresForm03: normalizeShipStoresForm03(raw.shipStoresForm02),
    };
  }

  return {
    shipStoresForm02: normalizeShipStoresForm02(raw.shipStoresForm02),
    shipStoresForm03: normalizeShipStoresForm03(raw.shipStoresForm03),
  };
}

function normalizeCrewEffectForms(raw: Partial<AppData>): {
  crewEffectForm02: ReturnType<typeof normalizeCrewEffectForm02>;
  crewEffectForm03: ReturnType<typeof normalizeCrewEffectForm03>;
} {
  const seedVersion = typeof raw.seedVersion === 'number' ? raw.seedVersion : 0;
  const migrateGermanyTo03 = seedVersion < APP_DATA_SCHEMA_VERSION && raw.crewEffectForm03 == null;

  if (migrateGermanyTo03) {
    return {
      crewEffectForm02: normalizeCrewEffectForm02(undefined),
      crewEffectForm03: normalizeCrewEffectForm03(raw.crewEffectForm02),
    };
  }

  return {
    crewEffectForm02: normalizeCrewEffectForm02(raw.crewEffectForm02),
    crewEffectForm03: normalizeCrewEffectForm03(raw.crewEffectForm03),
  };
}

/**
 * Additive ship metres: moulded depth + draft fore/aft.
 * Legacy `maximumPresentDraft` seeds both drafts when the new fields are empty.
 */
function migrateLegacyShipDraftFields(
  ship: ShipInfo & Record<string, unknown>,
  rawShip: Partial<ShipInfo> | Record<string, unknown> | undefined,
): void {
  ship.mouldedDepth = String(ship.mouldedDepth ?? '').trim();
  ship.draftFore = String(ship.draftFore ?? '').trim();
  ship.draftAft = String(ship.draftAft ?? '').trim();
  ship.heightKeelToMastTop = String(ship.heightKeelToMastTop ?? '').trim();

  const legacy = String(
    (rawShip as { maximumPresentDraft?: unknown } | undefined)?.maximumPresentDraft ?? '',
  ).trim();
  if (legacy && !ship.draftFore && !ship.draftAft) {
    ship.draftFore = legacy;
    ship.draftAft = legacy;
  }
  delete ship['maximumPresentDraft'];
}

export function rescueOrphanCrew(crew: CrewMember[]): CrewMember[] {
  return crew.map((m) => {
    if (m.archived || m.onArrivalList || m.onDepartureList) return m;
    return { ...m, archived: true, onArrivalList: false, onDepartureList: false };
  });
}

export function rescueOrphanPassengers(passengers: PassengerMember[]): PassengerMember[] {
  return passengers.map((m) => {
    if (m.archived || m.onArrivalList || m.onDepartureList) return m;
    return { ...m, archived: true, onArrivalList: false, onDepartureList: false };
  });
}
