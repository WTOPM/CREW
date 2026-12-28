import type { AppData } from './crew.models';
import type { EtaImportedRoute, EtaPlan } from './eta.models';

/**
 * Voyage/home payload inside a snapshot — excludes inventories, ETA library,
 * ship speed table, and the snapshot lists themselves (those live on live
 * AppData / shared crew-data.json).
 * The working ETA voyage is stored on the snapshot entry and restored with it.
 * Saved ETA plans and the vessel speed table stay global.
 */
export type AppMainSnapshot = Omit<
  AppData,
  | 'dgLibrary'
  | 'reeferLibrary'
  | 'etaLibrary'
  | 'pplanLibrary'
  | 'shipSpeeds'
  | 'shipFoCurve'
  | 'seedVersion'
  | 'appSnapshots'
  | 'dgPageArchives'
  | 'reeferPageArchives'
>;

/** Working ETA voyage saved with one program state. */
export interface AppSnapshotEtaState {
  draft: EtaPlan;
  importedRoute: EtaImportedRoute | null;
}

export interface AppSnapshotEntry {
  id: string;
  label: string;
  savedAt: string;
  portName: string;
  voyageNumber: string;
  arrivalDate: string;
  data: AppMainSnapshot;
  /** Working ETA at save time. Missing on older snapshots. */
  eta?: AppSnapshotEtaState | null;
}

export interface AppSnapshotSession {
  loadedId: string;
  liveBackup: AppMainSnapshot;
  /** ETA that was live before the snapshot was opened. */
  liveBackupEta?: AppSnapshotEtaState | null;
}

export const APP_SNAPSHOT_STORAGE_KEY = 'crew-app-snapshots';
export const APP_SNAPSHOT_SESSION_KEY = 'crew-app-snapshot-session';
