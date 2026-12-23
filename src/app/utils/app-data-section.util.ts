import { APP_DATA_SCHEMA_VERSION } from '../data/empty-app-data';
import { AppData } from '../models/crew.models';

/** Main nav sections (merge-on-save slices). */
export type AppSection = 'home' | 'dg' | 'reefer' | 'eta' | 'fuel' | 'phone' | 'pplan' | 'settings';

export const APP_SECTIONS: AppSection[] = [
  'home',
  'dg',
  'reefer',
  'eta',
  'fuel',
  'phone',
  'pplan',
  'settings',
];

export const APP_SECTION_LABELS: Record<AppSection, string> = {
  home: 'Home',
  dg: 'DG',
  reefer: 'REEFER',
  eta: 'ETA',
  fuel: 'FUEL',
  phone: 'PHONE',
  pplan: 'P.PLAN',
  settings: 'Settings',
};

export function sectionFromRoutePath(urlPath: string): AppSection | null {
  const path = urlPath.split('?')[0].split('#')[0];
  if (path === '' || path === '/') return 'home';
  if (path === '/dg' || path.startsWith('/dg/')) return 'dg';
  if (path === '/reefer' || path.startsWith('/reefer/')) return 'reefer';
  if (path === '/eta' || path.startsWith('/eta/')) return 'eta';
  if (path === '/fuel' || path.startsWith('/fuel/')) return 'fuel';
  if (path === '/phone' || path.startsWith('/phone/')) return 'phone';
  if (path === '/pplan' || path.startsWith('/pplan/')) return 'pplan';
  if (path === '/settings' || path.startsWith('/settings/')) return 'settings';
  return null;
}

/** Fields owned by a section for merge-on-save / reload-on-tab. */
export function pickSectionSlice(data: AppData, section: AppSection): Partial<AppData> {
  switch (section) {
    case 'home':
      return {
        crew: data.crew,
        crewArrivalOrder: data.crewArrivalOrder,
        crewDepartureOrder: data.crewDepartureOrder,
        crewArr: data.crewArr,
        passengers: data.passengers,
        passengerArrivalOrder: data.passengerArrivalOrder,
        passengerDepartureOrder: data.passengerDepartureOrder,
        paxArr: data.paxArr,
        portCallHistory: data.portCallHistory,
        portOfCall: data.portOfCall,
        shipStoresSettingsDocId: data.shipStoresSettingsDocId,
        shipStoresForm: data.shipStoresForm,
        shipStoresForm02: data.shipStoresForm02,
        shipStoresForm03: data.shipStoresForm03,
        crewEffectForm: data.crewEffectForm,
        crewEffectForm02: data.crewEffectForm02,
        crewEffectForm03: data.crewEffectForm03,
        nilListForm: data.nilListForm,
        shipMoneyForm: data.shipMoneyForm,
        cashAdvanceForm: data.cashAdvanceForm,
        crewMoneyListForm: data.crewMoneyListForm,
        narcoticListForm: data.narcoticListForm,
        appSnapshots: data.appSnapshots,
      };
    case 'dg':
      return {
        dgLibrary: data.dgLibrary,
        dgUnReference: data.dgUnReference,
        dgEmsReference: data.dgEmsReference,
        dgPageArchives: data.dgPageArchives,
        depRepLibrary: data.depRepLibrary,
      };
    case 'reefer':
      return { reeferLibrary: data.reeferLibrary, reeferPageArchives: data.reeferPageArchives };
    case 'eta':
      return { etaLibrary: data.etaLibrary };
    case 'fuel':
      return { fuelLibrary: data.fuelLibrary, adWorkspace: data.adWorkspace };
    case 'phone':
      return { phoneLibrary: data.phoneLibrary };
    case 'pplan':
      return { pplanLibrary: data.pplanLibrary };
    case 'settings':
      return {
        ship: data.ship,
        shipSpeeds: data.shipSpeeds,
        shipFoCurve: data.shipFoCurve,
        ports: data.ports,
        ranks: data.ranks,
        nationalities: data.nationalities,
        documentOverlay: data.documentOverlay,
        shipAssets: data.shipAssets,
        outputSettings: data.outputSettings,
        printPackages: data.printPackages,
        customDocuments: data.customDocuments,
      };
  }
}

/** Overlay disk section slice onto in-memory state; always refresh shared ship from disk. */
export function mergeSectionFromDisk(target: AppData, source: AppData, section: AppSection): AppData {
  return {
    ...target,
    ...pickSectionSlice(source, section),
    ship: source.ship,
    seedVersion: source.seedVersion ?? target.seedVersion,
  };
}

/** Merge in-memory section edits into on-disk snapshot before write. */
export function mergeSectionForSave(disk: AppData, memory: AppData, section: AppSection): AppData {
  return {
    ...disk,
    ...pickSectionSlice(memory, section),
    /** Voyage fields edited on Home; output folder prefs from the top bar on Home / DG / Reefer. */
    ship: memory.ship,
    outputSettings: memory.outputSettings,
    /** Document overlay prefs edited from Home document menus. */
    ...(section === 'home' || section === 'settings'
      ? {
          documentOverlay: memory.documentOverlay,
          shipAssets: memory.shipAssets,
        }
      : {}),
    seedVersion: APP_DATA_SCHEMA_VERSION,
  };
}

/**
 * Merge several dirty sections from RAM into the on-disk blob.
 * Needed when the user edits multiple tabs before Save / Quit (no tab-leave flush).
 */
export function mergeSectionsForSave(
  disk: AppData,
  memory: AppData,
  sections: readonly AppSection[],
): AppData {
  const unique = [...new Set(sections)];
  if (!unique.length) {
    // No section tracked — still push shared ship / output prefs.
    return {
      ...disk,
      ship: memory.ship,
      outputSettings: memory.outputSettings,
      seedVersion: APP_DATA_SCHEMA_VERSION,
    };
  }
  let next = disk;
  for (const section of unique) {
    next = mergeSectionForSave(next, memory, section);
  }
  return next;
}

/**
 * Strip UI-only “which document tab is open” prefs so switching Select document
 * does not count as unsaved edits (data still updates in RAM for the preview).
 */
function stripFormSessionUiPrefs(data: AppData): AppData {
  return {
    ...data,
    shipStoresSettingsDocId: 'shipStores',
    portOfCall: {
      ...data.portOfCall,
      settingsDocId: 'portOfCall',
    },
  };
}

/**
 * True when settings-modal slices differ (document forms on Home + Settings lists/overlays).
 * Used as a fallback dirty check when a cell blur may have raced ClickOutside.
 * Ignores Select-document tab prefs (portOfCall.settingsDocId / shipStoresSettingsDocId).
 */
export function formSessionSlicesChanged(a: AppData, b: AppData): boolean {
  const left = stripFormSessionUiPrefs(a);
  const right = stripFormSessionUiPrefs(b);
  return (
    JSON.stringify(pickSectionSlice(left, 'home')) !==
      JSON.stringify(pickSectionSlice(right, 'home')) ||
    JSON.stringify(pickSectionSlice(left, 'settings')) !==
      JSON.stringify(pickSectionSlice(right, 'settings'))
  );
}
